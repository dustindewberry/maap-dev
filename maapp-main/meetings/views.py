from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsSponsorUser
from accounts.sponsor_access import (
    get_conference_sponsorship_for_user,
    sponsor_user_can_access_conference,
)
from conferences.models import Conference
from core.permissions import IsAdminOrStaff
from meetings.models import DelegateSlotBlock, Meeting, ScheduleRun, SponsorSlotBlock
from meetings.serializers import (
    DelegateSlotBlockSerializer,
    DelegateSlotBlockWriteSerializer,
    EventScheduleSerializer,
    MeetingSlotSerializer,
    MeetingSerializer,
    MeetingWriteSerializer,
    SponsorSlotBlockSerializer,
    SponsorSlotBlockWriteSerializer,
)
from meetings.services import SchedulingError, get_or_create_active_slots


class EventScheduleView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def get(self, request, conference_id):
        conference = get_object_or_404(Conference, id=conference_id)
        latest_run = (
            ScheduleRun.objects.filter(conference=conference)
            .order_by("-generated_at")
            .first()
        )
        meetings = (
            Meeting.objects.filter(slot__conference=conference)
            .exclude(status=Meeting.STATUS_CANCELLED)
            .select_related(
                "slot",
                "delegate",
                "conference_sponsorship__sponsor_company__company",
                "schedule_run",
            )
            .order_by("slot__starts_at", "slot__slot_index")
        )

        serializer = EventScheduleSerializer(
            {"schedule_run": latest_run, "meetings": meetings}
        )
        return Response(serializer.data, status=status.HTTP_200_OK)


class SponsorEventScheduleView(APIView):
    permission_classes = [IsAuthenticated, IsSponsorUser]

    def get(self, request, conference_id):
        conference = get_object_or_404(Conference, id=conference_id)
        if not sponsor_user_can_access_conference(request.user, conference):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You do not have access to this conference.")

        sponsorship = get_conference_sponsorship_for_user(request.user, conference)

        latest_run = (
            ScheduleRun.objects.filter(
                conference=conference,
                status__in=[ScheduleRun.STATUS_GENERATED, ScheduleRun.STATUS_CONFIRMED],
            )
            .order_by("-generated_at")
            .first()
        )

        if not latest_run:
            serializer = EventScheduleSerializer({"schedule_run": None, "meetings": []})
            return Response(serializer.data, status=status.HTTP_200_OK)

        meetings = (
            Meeting.objects.filter(
                slot__conference=conference,
                conference_sponsorship=sponsorship,
                schedule_run=latest_run,
            )
            .exclude(status=Meeting.STATUS_CANCELLED)
            .select_related(
                "slot",
                "delegate",
                "conference_sponsorship__sponsor_company__company",
                "schedule_run",
            )
            .order_by("slot__starts_at", "slot__slot_index")
        )

        serializer = EventScheduleSerializer(
            {"schedule_run": latest_run, "meetings": meetings}
        )
        return Response(serializer.data, status=status.HTTP_200_OK)


class EventSlotsView(APIView):
    permission_classes = (IsAdminOrStaff,)

    def get(self, request, conference_id):
        conference = get_object_or_404(Conference, id=conference_id)
        try:
            slots = get_or_create_active_slots(conference=conference)
        except SchedulingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        serializer = MeetingSlotSerializer(slots, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class MeetingViewSet(viewsets.ModelViewSet):
    permission_classes = (IsAdminOrStaff,)
    queryset = Meeting.objects.select_related(
        "slot",
        "delegate",
        "conference_sponsorship__sponsor_company__company",
        "schedule_run",
    )

    def get_queryset(self):
        queryset = super().get_queryset().order_by("slot__starts_at", "slot__slot_index")
        conference_id = self.request.query_params.get("conference_id")
        if conference_id:
            queryset = queryset.filter(slot__conference_id=conference_id)
        return queryset

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return MeetingWriteSerializer
        return MeetingSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        conference_id = self.request.data.get("conference_id")
        if not conference_id:
            conference_id = self.request.query_params.get("conference_id")
        if (
            not conference_id
            and self.action in ("update", "partial_update", "retrieve", "destroy")
            and self.kwargs.get("pk")
        ):
            conference_id = str(self.get_object().slot.conference_id)
        context["conference_id"] = conference_id
        return context


class SponsorSlotBlockViewSet(viewsets.ModelViewSet):
    permission_classes = (IsAdminOrStaff,)
    queryset = SponsorSlotBlock.objects.select_related(
        "conference_sponsorship__sponsor_company__company",
        "slot",
    )

    def get_queryset(self):
        conference_id = self.request.query_params.get("conference_id")
        queryset = super().get_queryset().order_by("slot__starts_at", "slot__slot_index")
        if conference_id:
            queryset = queryset.filter(conference_sponsorship__conference_id=conference_id)
        return queryset

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return SponsorSlotBlockWriteSerializer
        return SponsorSlotBlockSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        conference_id = self.request.query_params.get("conference_id")
        if (
            not conference_id
            and self.action in ("update", "partial_update", "retrieve", "destroy")
            and self.kwargs.get("pk")
        ):
            conference_id = str(self.get_object().conference_sponsorship.conference_id)
        context["conference_id"] = conference_id
        return context


class DelegateSlotBlockViewSet(viewsets.ModelViewSet):
    permission_classes = (IsAdminOrStaff,)
    queryset = DelegateSlotBlock.objects.select_related(
        "conference_delegate__delegate",
        "slot",
    )

    def get_queryset(self):
        conference_id = self.request.query_params.get("conference_id")
        queryset = super().get_queryset().order_by("slot__starts_at", "slot__slot_index")
        if conference_id:
            queryset = queryset.filter(conference_delegate__conference_id=conference_id)
        return queryset

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return DelegateSlotBlockWriteSerializer
        return DelegateSlotBlockSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        conference_id = self.request.query_params.get("conference_id")
        if (
            not conference_id
            and self.action in ("update", "partial_update", "retrieve", "destroy")
            and self.kwargs.get("pk")
        ):
            conference_id = str(self.get_object().conference_delegate.conference_id)
        context["conference_id"] = conference_id
        return context
