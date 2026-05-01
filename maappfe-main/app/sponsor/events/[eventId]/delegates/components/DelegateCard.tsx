"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DollarIcon, UsersIcon } from "../../../../../admin/lib/components/Icons";
import type { SponsorListDelegate } from "../types";
import { fullName, getDelegateData, stripTrackNumbers } from "../utils";
import { Avatar } from "./Avatar";

type DelegateCardProps = {
  delegate: SponsorListDelegate;
  profileHref: string;
};

export function DelegateCard({ delegate, profileHref }: DelegateCardProps) {
  const delegateData = getDelegateData(delegate);
  const displayTrack = stripTrackNumbers(delegate.track?.name);

  const derived = useMemo(() => {
    const timelineTrimmed = delegateData.timeline ? delegateData.timeline.trim() : "";
    const timelineShort =
      timelineTrimmed.length > 20 ? `${timelineTrimmed.slice(0, 20)}..` : timelineTrimmed;
    const projectDesc = delegateData.projectDescription || "";
    const deptObj = delegateData.deptObjectives || "";
    const projectDescTruncated = projectDesc.length > 100 ? `${projectDesc.substring(0, 100)}...` : projectDesc;
    const deptObjTruncated = deptObj.length > 100 ? `${deptObj.substring(0, 100)}...` : deptObj;

    return { timelineShort, projectDesc, deptObj, projectDescTruncated, deptObjTruncated };
  }, [delegateData]);

  return (
    <div className="card-container py-3 px-4 flex flex-col gap-3 min-[1120px]:flex-row min-[1120px]:items-center min-[1120px]:justify-between">
      <div className="flex items-start min-[1120px]:items-center gap-3 min-[1120px]:gap-4 min-w-0 flex-1">
        <Avatar delegate={delegate} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-sm min-[1120px]:text-base text-gray-900">
                {fullName(delegate) || "—"}
              </div>
            </div>
          </div>
          <div
            className="mt-1 text-xs min-[1120px]:text-sm text-gray-600 whitespace-normal break-words"
            style={{ maxWidth: "400px" }}
          >
            {delegate.company?.name || "—"}
            {delegate.title ? ", " : ""}
            {delegate.title ? <span className="font-semibold">{delegate.title}</span> : ""}
            {displayTrack ? "\u00A0\u00A0|\u00A0\u00A0" : ""}
            {displayTrack}
          </div>

          <div className="flex flex-col gap-3 mt-2 min-[1120px]:hidden">
            <div className="flex items-center gap-1.5 flex-wrap">
              {delegateData.totalBudget ? (
                <span className="inline-flex items-center gap-1 badge-green-small">
                  <DollarIcon />
                  {delegateData.totalBudget}
                </span>
              ) : null}
              {delegateData.reportsCount ? (
                <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                  <UsersIcon />
                  <span className="truncate">{delegateData.reportsCount}</span>
                </span>
              ) : null}
              {derived.timelineShort ? (
                <span className="inline-flex items-center gap-1 badge-green-small">{derived.timelineShort}</span>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 max-w-[420px]">
              {derived.projectDesc ? (
                <div className="text-xs min-[1120px]:text-sm text-gray-700">
                  <span className="font-semibold">Project Description: </span>
                  {derived.projectDescTruncated}
                  {derived.projectDesc.length > 100 ? (
                    <Link href={profileHref} className="font-semibold text-[#0D5EBF] ml-1">
                      view more
                    </Link>
                  ) : null}
                </div>
              ) : null}
              {derived.deptObj ? (
                <div className="text-xs min-[1120px]:text-sm text-gray-700">
                  <span className="font-semibold">Key Dept Objectives: </span>
                  {derived.deptObjTruncated}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="flex w-full min-w-0 min-[1120px]:w-auto flex-col min-[1120px]:flex-row items-start min-[1120px]:items-center gap-3 flex-shrink-0">
        <div className="hidden min-[1120px]:flex flex-col gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {delegateData.totalBudget ? (
              <span className="inline-flex items-center gap-1 badge-green-small">
                <DollarIcon />
                {delegateData.totalBudget}
              </span>
            ) : null}
            {delegateData.reportsCount ? (
              <span className="inline-flex items-center gap-1 badge-green-small max-w-[150px] min-w-0">
                <UsersIcon />
                <span className="truncate">{delegateData.reportsCount}</span>
              </span>
            ) : null}
            {derived.timelineShort ? (
              <span className="inline-flex items-center gap-1 badge-green-small">{derived.timelineShort}</span>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 w-[420px]">
            {derived.projectDesc ? (
              <div className="text-xs min-[1120px]:text-sm text-gray-700">
                <span className="font-semibold">Project Description: </span>
                {derived.projectDescTruncated}
                {derived.projectDesc.length > 100 ? (
                  <Link href={profileHref} className="font-semibold text-[#0D5EBF] ml-1">
                    view more
                  </Link>
                ) : null}
              </div>
            ) : null}
            {derived.deptObj ? (
              <div className="text-xs min-[1120px]:text-sm text-gray-700">
                <span className="font-semibold">Key Dept Objectives: </span>
                {derived.deptObjTruncated}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-col items-stretch gap-2 flex-shrink-0 min-[1120px]:w-auto min-[1120px]:items-end">
          <div className="flex w-full min-[1120px]:w-auto flex-col min-[1120px]:flex-row items-stretch min-[600px]:items-center min-[1120px]:items-center gap-2 flex-shrink-0">
            <Link
              href={profileHref}
              className="btn-primary w-full min-[600px]:w-1/2 min-[1120px]:w-auto min-[1120px]:max-w-none justify-center text-center whitespace-normal min-[1120px]:whitespace-nowrap text-xs min-[1120px]:text-sm px-3 min-[1120px]:px-6 py-2 min-[1120px]:py-3"
            >
              View Profile
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
