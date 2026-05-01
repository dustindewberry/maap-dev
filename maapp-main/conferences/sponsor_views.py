from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView
from rest_framework.generics import RetrieveAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsSponsorUser
from accounts.sponsor_access import (
    get_conference_sponsorship_for_user,
    sponsor_user_can_access_conference,
    sponsor_user_can_submit_ranking,
    get_accessible_conference_sponsorships_queryset,
)
from conferences.models import Conference
from conferences.serializers import RankingSubmissionSerializer, RankingSubmissionUpsertSerializer
from conferences.sponsor_serializers import SponsorEventListSerializer
from conferences.sponsor_serializers import SponsorEventDetailSerializer
from meetings.models import RankingItem, RankingSubmission


class SponsorEventListView(ListAPIView):
    """
    Sponsor portal: list conferences accessible to the logged-in sponsor company.
    """

    serializer_class = SponsorEventListSerializer
    permission_classes = [IsAuthenticated, IsSponsorUser]

    def get_queryset(self):
        return get_accessible_conference_sponsorships_queryset(self.request.user)


class SponsorEventDetailView(RetrieveAPIView):
    """
    Sponsor portal: detail for one accessible conference.
    """

    permission_classes = [IsAuthenticated, IsSponsorUser]
    serializer_class = SponsorEventDetailSerializer
    queryset = Conference.objects.all()
    lookup_url_kwarg = "conference_id"

    def get_object(self):
        conference = get_object_or_404(
            Conference.objects.prefetch_related(
                "faqs",
                "marketing_materials",
                "tracks",
            ),
            pk=self.kwargs["conference_id"],
        )

        if not sponsor_user_can_access_conference(self.request.user, conference):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You do not have access to this conference.")

        return conference

    def retrieve(self, request, *args, **kwargs):
        conference = self.get_object()
        serializer = self.get_serializer(
            conference,
            context={
                "request": request,
                "conference_sponsorship": get_conference_sponsorship_for_user(
                    request.user, conference
                ),
                "can_submit_ranking": sponsor_user_can_submit_ranking(
                    request.user, conference
                ),
            },
        )
        return Response(serializer.data)


class SponsorRankingSubmissionView(APIView):
    """
    Sponsor portal: get/update ranking submission for own sponsorship in a conference.
    """

    permission_classes = [IsAuthenticated, IsSponsorUser]

    def _get_conference_and_sponsorship(self, request, conference_id, sponsorship_id=None):
        conference = get_object_or_404(
            Conference.objects.select_related("scheduling_settings"),
            pk=conference_id,
        )
        sponsorship = get_conference_sponsorship_for_user(request.user, conference)
        if not sponsorship or not sponsor_user_can_access_conference(request.user, conference):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You do not have access to this conference.")
        if sponsorship_id and str(sponsorship.id) != str(sponsorship_id):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You do not have access to this sponsorship.")
        return conference, sponsorship

    def get(self, request, conference_id, sponsorship_id=None):
        _, sponsorship = self._get_conference_and_sponsorship(
            request, conference_id, sponsorship_id
        )

        submission = (
            RankingSubmission.objects.filter(conference_sponsorship=sponsorship)
            .prefetch_related("items")
            .first()
        )
        if not submission:
            return Response({"detail": "Ranking not found."}, status=404)

        return Response(RankingSubmissionSerializer(submission).data, status=200)

    @transaction.atomic
    def put(self, request, conference_id, sponsorship_id=None):
        conference, sponsorship = self._get_conference_and_sponsorship(
            request, conference_id, sponsorship_id
        )

        if not sponsor_user_can_submit_ranking(request.user, conference):
            return Response(
                {"detail": "Ranking submission is not allowed for this conference."},
                status=403,
            )

        serializer = RankingSubmissionUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        submission, _ = RankingSubmission.objects.get_or_create(
            conference_sponsorship=sponsorship,
            defaults={"status": data["status"]},
        )

        submission.status = data["status"]
        if submission.status == RankingSubmission.STATUS_SUBMITTED:
            from django.utils import timezone

            submission.submitted_at = timezone.now()
            submission.submitted_by = request.user
        else:
            submission.submitted_at = None
            submission.submitted_by = None
        submission.save()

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
