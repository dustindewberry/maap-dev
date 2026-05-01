from django.contrib import admin
from .models import Company, SponsorCompany

@admin.register(Company)
class CompanyAdmin(admin.ModelAdmin):
    list_display = ("name", "company_type", "salesforce_id")
    search_fields = ("name", "salesforce_id")
    list_filter = ("company_type",)

@admin.register(SponsorCompany)
class SponsorCompanyAdmin(admin.ModelAdmin):
    list_display = ("company",)
    search_fields = ("company__name", "company__salesforce_id")
