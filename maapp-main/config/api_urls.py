from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from accounts.views import AdminUserViewSet
from companies.views import SponsorViewSet
from conferences.views import (
    ConferenceViewSet,
    GenerateRandomRankingsView,
    ConferenceScheduleExportView,
    ConferenceSchedulingSettingsView,
    GenerateScheduleView,
    RankingSubmissionUpsertView,
)

from conferences.sponsor_views import (
    SponsorEventDetailView,
    SponsorEventListView,
    SponsorRankingSubmissionView,
)

from delegates.views import ConferenceDelegateViewSet, DelegateViewSet
from meetings.views import (
    DelegateSlotBlockViewSet,
    EventScheduleView,
    EventSlotsView,
    MeetingViewSet,
    SponsorEventScheduleView,
    SponsorSlotBlockViewSet,
)

from delegates.sponsor_views import (
    SponsorConferenceDelegateDetailView,
    SponsorConferenceDelegateListView,
)

from conferences.views import (
    ConferenceViewSet,
    GenerateRandomRankingsView,
    ConferenceScheduleExportView,
    ConferenceNawWorkbookExportView,
    ConferenceSchedulingSettingsView,
    GenerateScheduleView,
    RankingSubmissionUpsertView,
)


router = DefaultRouter(trailing_slash=False)
router.register("admins", AdminUserViewSet, basename="admin-user")
router.register("events", ConferenceViewSet, basename="conference")
router.register("delegates", DelegateViewSet, basename="delegate")
router.register(
    "conference-delegates", ConferenceDelegateViewSet, basename="conference-delegate"
)
router.register("sponsors", SponsorViewSet, basename="sponsor")
router.register("meetings", MeetingViewSet, basename="meeting")
router.register(
    "sponsor-slot-blocks", SponsorSlotBlockViewSet, basename="sponsor-slot-block"
)
router.register(
    "delegate-slot-blocks", DelegateSlotBlockViewSet, basename="delegate-slot-block"
)


urlpatterns = [
    path("auth/login/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("", include(router.urls)),
    path(
        "events/<uuid:conference_id>/rankings/<uuid:sponsorship_id>",
        RankingSubmissionUpsertView.as_view(),
        name="ranking-upsert",
    ),
    path(
        "events/<uuid:conference_id>/generate-schedule",
        GenerateScheduleView.as_view(),
        name="generate-schedule",
    ),
    path(
        "events/<uuid:conference_id>/generate-random-rankings",
        GenerateRandomRankingsView.as_view(),
        name="generate-random-rankings",
    ),
    path(
        "events/<uuid:conference_id>/schedule",
        EventScheduleView.as_view(),
        name="event-schedule",
    ),
    path(
        "events/<uuid:conference_id>/schedule-export",
        ConferenceScheduleExportView.as_view(),
        name="event-schedule-export",
    ),
    path(
        "events/<uuid:conference_id>/delegates-export",
        ConferenceNawWorkbookExportView.as_view(),
        name="event-delegates-export",
    ),
    path(
        "events/<uuid:conference_id>/slots",
        EventSlotsView.as_view(),
        name="event-slots",
    ),
    path(
        "events/<uuid:conference_id>/settings",
        ConferenceSchedulingSettingsView.as_view(),
        name="event-settings",
    ),
    path(
        "sponsor/events",
        SponsorEventListView.as_view(),
        name="sponsor-event-list",
    ),
    path(
        "sponsor/events/<uuid:conference_id>",
        SponsorEventDetailView.as_view(),
        name="sponsor-event-detail",
    ),
    path(
        "sponsor/events/<uuid:conference_id>/delegates",
        SponsorConferenceDelegateListView.as_view(),
        name="sponsor-event-delegate-list",
    ),
    path(
        "sponsor/events/<uuid:conference_id>/delegates/<uuid:conference_delegate_id>",
        SponsorConferenceDelegateDetailView.as_view(),
        name="sponsor-event-delegate-detail",
    ),
    path(
        "sponsor/events/<uuid:conference_id>/rankings",
        SponsorRankingSubmissionView.as_view(),
        name="sponsor-ranking-upsert",
    ),
    path(
        "sponsor/events/<uuid:conference_id>/rankings/<uuid:sponsorship_id>",
        SponsorRankingSubmissionView.as_view(),
        name="sponsor-ranking-upsert-with-sponsorship",
    ),
    path(
        "sponsor/events/<uuid:conference_id>/schedule",
        SponsorEventScheduleView.as_view(),
        name="sponsor-event-schedule",
    ),
]
