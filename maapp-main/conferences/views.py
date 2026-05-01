from io import BytesIO
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from django.http import HttpResponse
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from openpyxl import Workbook
from openpyxl.styles import Font

from conferences.models import (
    Conference,
    ConferenceSchedulingSettings,
    ConferenceSponsorship,
    ConferenceSponsorshipTrack,
    Track,
)
from conferences.serializers import (
    ConferenceDetailSerializer,
    ConferenceListSerializer,
    ConferenceSchedulingSettingsSerializer,
    RankingSubmissionSerializer,
    RankingSubmissionUpsertSerializer,
    RandomRankingGenerationSerializer,
)
from core.permissions import IsAdminOrStaff
from delegates.models import ConferenceDelegate, NAWInformation
from meetings.models import Meeting, RankingItem, RankingSubmission
from meetings.serializers import ScheduleRunSerializer
from meetings.services import (
    RandomRankingGenerationError,
    SchedulingError,
    generate_schedule_for_conference,
    generate_random_rankings_for_conference,
    regenerate_slots_for_conference,
)

from conferences.services.naw_export import build_naw_export_workbook


class ConferenceViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = (IsAdminOrStaff,)

    def get_queryset(self):
        base = Conference.objects.all().order_by("-start_date")

        if self.action == "list":
            return base.only(
                "id",
                "name",
                "code",
                "start_date",
                "end_date",
                "status",
                "timezone",
            )

        return base.prefetch_related(
            Prefetch(
                "sponsorships",
                queryset=ConferenceSponsorship.objects.select_related(
                    "sponsor_company__company", "sponsorship_level"
                ).prefetch_related(
                    Prefetch(
                        "track_links",
                        queryset=ConferenceSponsorshipTrack.objects.select_related(
                            "track"
                        ).order_by("track__order", "track__name"),
                    )
                ),
            ),
            Prefetch("tracks", queryset=Track.objects.order_by("order", "name")),
            Prefetch(
                "conference_delegates",
                queryset=ConferenceDelegate.objects.select_related(
                    "delegate__company", "track"
                )
                .prefetch_related(
                    Prefetch(
                        "delegate__naw_information",
                        queryset=NAWInformation.objects.order_by("-created_at"),
                        to_attr="prefetched_naw_information",
                    )
                )
                .order_by("delegate__last_name", "delegate__first_name"),
            ),
        )

    def get_serializer_class(self):
        if self.action == "retrieve":
            return ConferenceDetailSerializer
        return ConferenceListSerializer


class RankingSubmissionUpsertView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def get(self, request, conference_id, sponsorship_id):
        try:
            sponsorship = ConferenceSponsorship.objects.get(
                id=sponsorship_id, conference_id=conference_id
            )
        except ConferenceSponsorship.DoesNotExist:
            return Response({"detail": "Sponsor not found."}, status=404)

        submission = (
            RankingSubmission.objects.filter(conference_sponsorship=sponsorship)
            .prefetch_related("items")
            .first()
        )
        if not submission:
            return Response({"detail": "Ranking not found."}, status=404)

        return Response(RankingSubmissionSerializer(submission).data, status=200)

    @transaction.atomic
    def put(self, request, conference_id, sponsorship_id):
        serializer = RankingSubmissionUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            sponsorship = ConferenceSponsorship.objects.select_related(
                "conference"
            ).get(id=sponsorship_id, conference_id=conference_id)
        except ConferenceSponsorship.DoesNotExist:
            return Response({"detail": "Sponsor not found."}, status=404)

        submission, _ = RankingSubmission.objects.get_or_create(
            conference_sponsorship=sponsorship,
            defaults={"status": data["status"]},
        )

        submission.status = data["status"]
        if submission.status == RankingSubmission.STATUS_SUBMITTED:
            submission.submitted_at = timezone.now()
            submission.submitted_by = request.user
        else:
            submission.submitted_at = None
            submission.submitted_by = None
        submission.save()

        # Replace items
        submission.items.all().delete()
        items = []
        for item in data["items"]:
            ranking_item = RankingItem(
                submission=submission,
                delegate_id=item["delegate_id"],
                rank=item["rank"],
            )
            ranking_item.full_clean()
            items.append(ranking_item)
        RankingItem.objects.bulk_create(items)

        return Response(RankingSubmissionSerializer(submission).data, status=200)


class GenerateScheduleView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def post(self, request, conference_id):
        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response({"detail": "Conference not found."}, status=404)
        try:
            schedule_run = generate_schedule_for_conference(
                conference=conference, generated_by=request.user
            )
        except SchedulingError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            ScheduleRunSerializer(schedule_run).data, status=status.HTTP_201_CREATED
        )


class GenerateRandomRankingsView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def post(self, request, conference_id):
        if not settings.DEBUG:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response(
                {"detail": "Conference not found."}, status=status.HTTP_404_NOT_FOUND
            )

        serializer = RandomRankingGenerationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data

        try:
            result = generate_random_rankings_for_conference(
                conference=conference,
                seed=payload.get("seed"),
                target_status=payload.get("status", RankingSubmission.STATUS_SUBMITTED),
                max_rank=payload.get("max_rank"),
                replace_existing=not payload.get("no_replace", False),
            )
        except RandomRankingGenerationError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "generated_sponsors": result["generated"],
                "skipped_sponsors": result["skipped"],
                "delegates_ranked_per_sponsor": result["rank_limit"],
                "active_sponsors": result["active_sponsor_count"],
                "active_delegates": result["active_delegate_count"],
                "status": payload.get("status", RankingSubmission.STATUS_SUBMITTED),
                "seed": payload.get("seed"),
                "max_rank": payload.get("max_rank"),
                "replace_existing": not payload.get("no_replace", False),
            },
            status=status.HTTP_201_CREATED,
        )


class ConferenceSchedulingSettingsView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def _sync_conference_timezone(self, conference, settings):
        # Use scheduling settings timezone as source of truth for scheduling/UI label.
        if not settings.timezone:
            settings.timezone = conference.timezone or "UTC"
            settings.save(update_fields=["timezone"])
        if conference.timezone != settings.timezone:
            conference.timezone = settings.timezone
            conference.save(update_fields=["timezone"])

    def get(self, request, conference_id):
        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response({"detail": "Conference not found."}, status=404)
        settings, _ = ConferenceSchedulingSettings.objects.get_or_create(
            conference=conference
        )
        self._sync_conference_timezone(conference, settings)
        serializer = ConferenceSchedulingSettingsSerializer(settings)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request, conference_id):
        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response({"detail": "Conference not found."}, status=404)
        settings, _ = ConferenceSchedulingSettings.objects.get_or_create(
            conference=conference
        )
        serializer = ConferenceSchedulingSettingsSerializer(
            settings, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        settings = serializer.save()
        self._sync_conference_timezone(conference, settings)
        try:
            regenerate_slots_for_conference(conference=conference, settings=settings)
        except SchedulingError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(serializer.data, status=status.HTTP_200_OK)

    def put(self, request, conference_id):
        return self.patch(request, conference_id)


class ConferenceScheduleExportView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def get(self, request, conference_id):
        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response({"detail": "Conference not found."}, status=404)

        meetings = list(
            Meeting.objects.filter(
                slot__conference=conference,
                slot__is_active=True,
            )
            .exclude(status=Meeting.STATUS_CANCELLED)
            .select_related(
                "slot",
                "delegate__company",
                "conference_sponsorship__sponsor_company__company",
            )
            .prefetch_related("conference_sponsorship__sponsor_company__users__user")
            .order_by(
                "conference_sponsorship__sponsor_company__company__name",
                "slot__starts_at",
                "slot__slot_index",
                "created_at",
            )
        )

        sponsorship_ids = [meeting.conference_sponsorship_id for meeting in meetings]
        sponsorship_hosts = {}
        sponsorship_objects = ConferenceSponsorship.objects.filter(
            id__in=sponsorship_ids
        ).prefetch_related("sponsor_company__users__user")
        role_priority = {"owner": 3, "admin": 2, "member": 1}
        for sponsorship in sponsorship_objects:
            user_links = sorted(
                sponsorship.sponsor_company.users.all(),
                key=lambda link: (
                    role_priority.get(link.role, 0),
                    str(link.created_at),
                ),
                reverse=True,
            )
            hosts_from_users = [
                link.user.email
                for link in user_links
                if link.is_active
                and link.user
                and link.user.is_active
                and link.user.email
            ]
            hosts_from_sf = [
                email.strip().lower()
                for email in (sponsorship.sponsor_company.host_emails or "").split(",")
                if email.strip()
            ]
            hosts = ",".join(list(dict.fromkeys(hosts_from_users + hosts_from_sf)))
            sponsorship_hosts[sponsorship.id] = hosts

        timezone_name = (
            getattr(getattr(conference, "scheduling_settings", None), "timezone", "")
            or conference.timezone
            or "UTC"
        )
        try:
            tz = ZoneInfo(timezone_name)
        except ZoneInfoNotFoundError:
            tz = ZoneInfo("UTC")

        workbook = Workbook()
        worksheet = workbook.active
        worksheet.title = "Sheet1"
        worksheet.column_dimensions["F"].width = 50.89

        headers = [
            "Unique ID",
            "Appointment type name",
            "Start date/time",
            "End date/time",
            "Hosts",
            "Appointment subject",
            "Attendees",
            "Appointment description",
            "Location",
            "Table",
            "Automatically accept attendees",
        ]
        worksheet.append(headers)

        for index, cell in enumerate(worksheet[1], start=1):
            cell.font = Font(bold=True)

        for appointment_index, meeting in enumerate(meetings, start=1):
            sponsor_company = meeting.conference_sponsorship.sponsor_company
            sponsor_name = sponsor_company.company.name
            delegate = meeting.delegate
            delegate_company_name = delegate.company.name if delegate.company_id else ""
            delegate_name = delegate.full_name
            start_local = meeting.slot.starts_at.astimezone(tz).replace(tzinfo=None)
            end_local = meeting.slot.ends_at.astimezone(tz).replace(tzinfo=None)
            hosts = sponsorship_hosts.get(meeting.conference_sponsorship_id, "")

            subject = (
                f"{sponsor_name} with {delegate_company_name} ({delegate_name})".strip()
            )
            location = "Table"

            row = [
                f"APPT-{appointment_index:04d}",
                "1:1 Meeting",
                start_local,
                end_local,
                hosts,
                subject,
                delegate.email or "",
                "",
                location,
                "",
                True,
            ]
            worksheet.append(row)
            current_row = worksheet.max_row
            worksheet[f"C{current_row}"].number_format = "m/d/yy h:mm AM/PM"
            worksheet[f"D{current_row}"].number_format = "m/d/yy h:mm AM/PM"

        output = BytesIO()
        workbook.save(output)
        output.seek(0)

        conference_label = (conference.code or conference.name or "conference").replace(
            " ", "_"
        )
        filename = f"{conference_label}_cvent_schedule.xlsx"
        response = HttpResponse(
            output.getvalue(),
            content_type=(
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            ),
        )
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response


class ConferenceNawWorkbookExportView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def get(self, request, conference_id):
        conference = Conference.objects.filter(id=conference_id).first()
        if not conference:
            return Response({"detail": "Conference not found."}, status=404)

        output = build_naw_export_workbook(conference)

        conference_label = (conference.code or conference.name or "conference").replace(
            " ", "_"
        )
        filename = f"{conference_label}_delegates_export.xlsx"

        response = HttpResponse(
            output.getvalue(),
            content_type=(
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            ),
        )
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response
