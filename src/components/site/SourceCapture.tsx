"use client";

import { useEffect } from "react";
import { rememberSource } from "@/lib/campaigns/tracking";

/** Remembers which campaign email (UTM tags) brought the visitor, so a later quote request can say so. */
export function SourceCapture() {
  useEffect(() => {
    rememberSource(window.location.search);
  }, []);
  return null;
}
