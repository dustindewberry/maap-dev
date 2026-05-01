from django.contrib import admin
from .models import (
    Delegate,
    DelegateProfile,
    NAWInformation,
    ConferenceDelegate,
    DelegatePreviousMeeting,
)


class DelegateProfileInline(admin.StackedInline):
    model = DelegateProfile
    extra = 0


class NAWInformationInline(admin.TabularInline):
    model = NAWInformation
    extra = 0


class ConferenceDelegateInline(admin.TabularInline):
    model = ConferenceDelegate
    extra = 0
    autocomplete_fields = ("conference", "track")


class DelegatePreviousMeetingInline(admin.TabularInline):
    model = DelegatePreviousMeeting
    extra = 0
    autocomplete_fields = ("sponsor_company",)


@admin.register(Delegate)
class DelegateAdmin(admin.ModelAdmin):
    list_display = ("full_name", "company", "email", "source", "is_active")
    search_fields = (
        "first_name",
        "last_name",
        "email",
        "salesforce_id",
        "bigquery_id",
        "company__name",
    )
    list_filter = ("source", "is_active")
    autocomplete_fields = ("company",)
    inlines = [
        DelegateProfileInline,
        NAWInformationInline,
        ConferenceDelegateInline,
        DelegatePreviousMeetingInline,
    ]


admin.site.register(DelegateProfile)
admin.site.register(NAWInformation)


@admin.register(ConferenceDelegate)
class ConferenceDelegateAdmin(admin.ModelAdmin):
    search_fields = (
        "conference__name",
        "conference__code",
        "delegate__first_name",
        "delegate__last_name",
        "delegate__email",
        "delegate__company__name",
    )
    autocomplete_fields = ("conference", "delegate", "track")
    list_filter = ("conference", "status")
    list_display = ("conference", "delegate", "status", "track")


admin.site.register(DelegatePreviousMeeting)
