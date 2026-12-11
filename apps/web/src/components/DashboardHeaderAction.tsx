"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddTargetWizardModal } from "./AddTargetWizardModal";

export function DashboardHeaderAction() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => setOpen(true)}
      >
        + Tambah Target <span aria-hidden="true">→</span>
      </button>

      <AddTargetWizardModal
        open={open}
        onClose={() => setOpen(false)}
        onServiceCreated={() => {
          router.refresh();
        }}
      />
    </>
  );
}
