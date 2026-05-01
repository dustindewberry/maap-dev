"use client";

import { useState } from "react";
import type { SponsorListDelegate } from "../types";
import { fullName, initials } from "../utils";

export function Avatar({ delegate }: { delegate: SponsorListDelegate }) {
  const url = delegate.headshot_url || "";
  const name = fullName(delegate) || "Delegate";
  const [imgOk, setImgOk] = useState(Boolean(url));

  return (
    <div className="h-12 w-12 overflow-hidden rounded-[4px] bg-gray-100 flex items-center justify-center ring-1 ring-gray-200">
      {url && imgOk ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={name}
          className="h-full w-full object-cover"
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="text-xs font-semibold text-gray-700">{initials(delegate)}</span>
      )}
    </div>
  );
}
