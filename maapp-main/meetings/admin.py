from django.contrib import admin
from .models import (
    RankingSubmission,
    RankingItem,
    ScheduleRun,
    SponsorSlotBlock,
    DelegateSlotBlock,
    MeetingSlot,
    Meeting,
)


class RankingItemInline(admin.TabularInline):
    model = RankingItem
    extra = 0
    autocomplete_fields = ("delegate",)
    ordering = ("rank",)


@admin.register(RankingSubmission)
class RankingSubmissionAdmin(admin.ModelAdmin):
    list_display = ("conference_sponsorship", "status", "submitted_at", "submitted_by")
    list_filter = ("status",)
    search_fields = (
        "conference_sponsorship__conference__name",
        "conference_sponsorship__conference__code",
        "conference_sponsorship__sponsor_company__company__name",
    )
    autocomplete_fields = ("conference_sponsorship", "submitted_by")
    inlines = [RankingItemInline]


@admin.register(ScheduleRun)
class ScheduleRunAdmin(admin.ModelAdmin):
    list_display = (
        "conference",
        "status",
        "generated_at",
        "confirmed_at",
        "generated_by",
        "confirmed_by",
    )
    list_filter = ("status",)
    search_fields = ("conference__name", "conference__code")
    autocomplete_fields = ("conference", "generated_by", "confirmed_by")


@admin.register(SponsorSlotBlock)
class SponsorSlotBlockAdmin(admin.ModelAdmin):
    list_display = ("conference_sponsorship", "slot", "reason", "created_at")
    search_fields = (
        "conference_sponsorship__conference__name",
        "conference_sponsorship__sponsor_company__company__name",
    )
    autocomplete_fields = ("conference_sponsorship", "slot")


@admin.register(DelegateSlotBlock)
class DelegateSlotBlockAdmin(admin.ModelAdmin):
    list_display = ("conference_delegate", "slot", "reason", "created_at")
    search_fields = (
        "conference_delegate__conference__name",
        "conference_delegate__delegate__last_name",
    )
    autocomplete_fields = ("conference_delegate", "slot")


@admin.register(MeetingSlot)
class MeetingSlotAdmin(admin.ModelAdmin):
    list_display = ("conference", "slot_index", "starts_at", "ends_at", "is_active")
    list_filter = ("conference", "is_active")
    search_fields = ("conference__name", "conference__code")
    autocomplete_fields = ("conference",)


@admin.register(Meeting)
class MeetingAdmin(admin.ModelAdmin):
    list_display = (
        "slot",
        "delegate",
        "conference_sponsorship",
        "status",
        "source",
        "created_at",
    )
    list_filter = ("status", "source", "slot__conference")
    search_fields = (
        "delegate__first_name",
        "delegate__last_name",
        "slot__conference__name",
        "slot__conference__code",
        "conference_sponsorship__sponsor_company__company__name",
    )
    autocomplete_fields = (
        "schedule_run",
        "slot",
        "delegate",
        "conference_sponsorship",
        "created_by",
    )
