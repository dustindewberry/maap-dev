from django.contrib import admin
from .models import (
    Conference,
    ConferenceSchedulingSettings,
    Track,
    ConferenceFAQ,
    MarketingMaterial,
    ConferenceSponsorship,
    ConferenceSponsorshipTrack,
    SponsorshipLevel,
)

# --- Inlines (best UX: see track links inside sponsorship) ---


class ConferenceSponsorshipTrackInline(admin.TabularInline):
    model = ConferenceSponsorshipTrack
    extra = 0
    # simplest + safe with big tables:
    raw_id_fields = ("track",)
    fields = ("track", "sponsorship_level_name", "status", "salesforce_id")
    readonly_fields = ("salesforce_id",)


class TrackInline(admin.TabularInline):
    model = Track
    extra = 0


class ConferenceFAQInline(admin.TabularInline):
    model = ConferenceFAQ
    extra = 0


class MarketingMaterialInline(admin.TabularInline):
    model = MarketingMaterial
    extra = 0


class ConferenceSponsorshipInline(admin.TabularInline):
    model = ConferenceSponsorship
    extra = 0
    autocomplete_fields = ("sponsor_company",)


class ConferenceSchedulingSettingsInline(admin.StackedInline):
    model = ConferenceSchedulingSettings
    extra = 0
    max_num = 1
    can_delete = False


@admin.register(Conference)
class ConferenceAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "start_date", "end_date", "status", "salesforce_id")
    search_fields = ("name", "code", "salesforce_id")
    list_filter = ("status",)
    inlines = [
        ConferenceSchedulingSettingsInline,
        TrackInline,
        ConferenceFAQInline,
        MarketingMaterialInline,
        ConferenceSponsorshipInline,
    ]


@admin.register(ConferenceSponsorship)
class ConferenceSponsorshipAdmin(admin.ModelAdmin):
    list_display = (
        "conference",
        "sponsor_company",
        "is_paid_in_full",
        "sponsorship_level_name",
        "status",
        "salesforce_id",
    )
    search_fields = (
        "conference__name",
        "conference__code",
        "sponsor_company__company__name",
        "salesforce_id",
    )
    list_filter = ("status", "is_paid_in_full")
    raw_id_fields = ("conference", "sponsor_company", "sponsorship_level")
    inlines = [ConferenceSponsorshipTrackInline]


# --- Standalone admin pages (helpful for debugging imports) ---


@admin.register(ConferenceSponsorshipTrack)
class ConferenceSponsorshipTrackAdmin(admin.ModelAdmin):
    list_display = (
        "conference",
        "sponsor_company",
        "track",
        "status",
        "sponsorship_level_name",
        "salesforce_id",
    )
    list_filter = ("status", "track__conference")
    search_fields = (
        "salesforce_id",
        "track__name",
        "track__conference__name",
        "track__conference__code",
        "conference_sponsorship__sponsor_company__company__name",
    )
    raw_id_fields = ("conference_sponsorship", "track")

    # performance: avoid N+1 queries in list view
    list_select_related = (
        "track",
        "track__conference",
        "conference_sponsorship",
        "conference_sponsorship__conference",
        "conference_sponsorship__sponsor_company",
        "conference_sponsorship__sponsor_company__company",
    )

    @admin.display(description="Conference")
    def conference(self, obj: ConferenceSponsorshipTrack):
        return obj.conference_sponsorship.conference

    @admin.display(description="Sponsor Company")
    def sponsor_company(self, obj: ConferenceSponsorshipTrack):
        return obj.conference_sponsorship.sponsor_company


@admin.register(Track)
class TrackAdmin(admin.ModelAdmin):
    search_fields = ("name", "conference__name", "conference__code")


@admin.register(SponsorshipLevel)
class SponsorshipLevelAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "priority")
    search_fields = ("name", "code")


@admin.register(ConferenceSchedulingSettings)
class ConferenceSchedulingSettingsAdmin(admin.ModelAdmin):
    list_display = (
        "conference",
        "meeting_day_start",
        "meeting_day_end",
        "meeting_length_minutes",
        "timezone",
        "two_day_time_option",
        "default_max_meetings_per_sponsor",
        "default_max_meetings_per_delegate",
    )
    search_fields = ("conference__name", "conference__code", "conference__salesforce_id")
    raw_id_fields = ("conference",)


admin.site.register(ConferenceFAQ)
admin.site.register(MarketingMaterial)
