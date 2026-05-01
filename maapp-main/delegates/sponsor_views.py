from django.db.models import BooleanField, Case, CharField, IntegerField, Prefetch, Q, Value, When
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import IsAuthenticated

from accounts.permissions import IsSponsorUser
from accounts.sponsor_access import (
    get_sponsor_track_ids_for_conference,
    sponsor_user_can_access_conference,
)
from conferences.models import Conference
from delegates.models import ConferenceDelegate, NAWInformation
from delegates.sponsor_serializers import (
    SponsorConferenceDelegateDetailSerializer,
    SponsorConferenceDelegateListSerializer,
)


class SponsorConferenceDelegateBaseView:
    permission_classes = [IsAuthenticated, IsSponsorUser]

    def get_conference(self):
        conference = get_object_or_404(
            Conference,
            pk=self.kwargs["conference_id"],
        )

        if not sponsor_user_can_access_conference(self.request.user, conference):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You do not have access to this conference.")

        return conference

    def get_sponsor_track_ids(self, conference):
        return set(get_sponsor_track_ids_for_conference(self.request.user, conference))


class SponsorConferenceDelegateListView(SponsorConferenceDelegateBaseView, ListAPIView):
    serializer_class = SponsorConferenceDelegateListSerializer

    def get_queryset(self):
        conference = self.get_conference()
        sponsor_track_ids = self.get_sponsor_track_ids(conference)

        search = self.request.query_params.get("search", "").strip()
        track_id = self.request.query_params.get("track_id")
        status = self.request.query_params.get("status")

        queryset = (
            ConferenceDelegate.objects.select_related(
                "delegate",
                "delegate__company",
                "track",
            )
            .prefetch_related(
                Prefetch(
                    "delegate__naw_information",
                    queryset=NAWInformation.objects.order_by("-created_at"),
                    to_attr="prefetched_naw_information",
                )
            )
            .filter(conference=conference)
            .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
        )

        if search:
            queryset = queryset.filter(
                Q(delegate__first_name__icontains=search)
                | Q(delegate__last_name__icontains=search)
                | Q(delegate__email__icontains=search)
                | Q(delegate__company__name__icontains=search)
                | Q(delegate__title__icontains=search)
            )

        if track_id:
            queryset = queryset.filter(track_id=track_id)

        if status:
            queryset = queryset.filter(status=status)

        if sponsor_track_ids:
            queryset = queryset.annotate(
                is_track_match=Case(
                    When(track_id__in=sponsor_track_ids, then=Value(True)),
                    default=Value(False),
                    output_field=BooleanField(),
                ),
                track_match_order=Case(
                    When(track_id__in=sponsor_track_ids, then=Value(0)),
                    When(track__isnull=False, then=Value(1)),
                    default=Value(2),
                    output_field=IntegerField(),
                ),
            )
        else:
            queryset = queryset.annotate(
                is_track_match=Value(False, output_field=BooleanField()),
                track_match_order=Case(
                    When(track__isnull=False, then=Value(1)),
                    default=Value(2),
                    output_field=IntegerField(),
                ),
            )

        queryset = queryset.annotate(
            track_name_for_sort=Coalesce(
                "track__name", Value("", output_field=CharField())
            )
        )

        return queryset.order_by(
            "track_match_order",
            "track_name_for_sort",
            "delegate__last_name",
            "delegate__first_name",
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        conference = self.get_conference()
        context["sponsor_track_ids"] = self.get_sponsor_track_ids(conference)
        return context


class SponsorConferenceDelegateDetailView(SponsorConferenceDelegateBaseView, RetrieveAPIView):
    serializer_class = SponsorConferenceDelegateDetailSerializer
    lookup_url_kwarg = "conference_delegate_id"

    def get_queryset(self):
        conference = self.get_conference()
        sponsor_track_ids = self.get_sponsor_track_ids(conference)
        return (
            ConferenceDelegate.objects.select_related(
                "delegate",
                "delegate__company",
                "track",
            )
            .prefetch_related(
                Prefetch(
                    "delegate__naw_information",
                    queryset=NAWInformation.objects.order_by("-created_at"),
                    to_attr="prefetched_naw_information",
                )
            )
            .filter(conference=conference)
            .exclude(status=ConferenceDelegate.STATUS_CANCELLED)
            .annotate(
                is_track_match=Case(
                    When(track_id__in=sponsor_track_ids, then=Value(True)),
                    default=Value(False),
                    output_field=BooleanField(),
                )
            )
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        conference = self.get_conference()
        context["sponsor_track_ids"] = self.get_sponsor_track_ids(conference)
        return context
