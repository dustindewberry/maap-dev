from rest_framework import serializers

from companies.models import Company, SponsorCompany


class CompanyUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Company
        fields = ("name", "company_type")


class SponsorCompanyUpdateSerializer(serializers.ModelSerializer):
    company = CompanyUpdateSerializer(required=False)

    class Meta:
        model = SponsorCompany
        fields = ("company",)

    def update(self, instance, validated_data):
        company_data = validated_data.pop("company", None)
        if company_data:
            for field, value in company_data.items():
                setattr(instance.company, field, value)
            instance.company.save()
        return super().update(instance, validated_data)
