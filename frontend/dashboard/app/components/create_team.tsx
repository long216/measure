"use client";

import { useTranslate } from "@/app/i18n/provider";
import { Plus } from "lucide-react";
import React, { SubmitEventHandler, useState } from "react";
import { useCreateTeamMutation } from "../query/hooks";
import { toastNegative, toastPositive } from "./toast";
import { Button } from "./button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./dialog";
import { Input } from "./input";

interface CreateTeamProps {
  disabled?: boolean;
  onSuccess?: (teamId: string) => void;
}

const CreateTeam: React.FC<CreateTeamProps> = ({ disabled, onSuccess }) => {
  const tr = useTranslate();

  const createTeam = useCreateTeamMutation();

  const [teamName, setTeamName] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleCreateTeam: SubmitEventHandler = async (event) => {
    event.preventDefault();
    if (teamName === "") {
      return;
    }
    try {
      const result = await createTeam.mutateAsync({ teamName });
      setDialogOpen(false);
      toastPositive(tr("Team {0} has been created", teamName));
      setTeamName("");
      if (onSuccess && result?.id) {
        onSuccess(result.id);
      }
    } catch (error) {
      toastNegative(
        tr(
          "Error creating team: {0}",
          error instanceof Error ? error.message : "Unknown error",
        ),
      );
    }
  };

  return (
    <>
      <Button
        variant="outline"
        disabled={disabled}
        onClick={() => setDialogOpen(true)}
      >
        <Plus /> {tr("Create Team")}
      </Button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-background text-foreground">
          <DialogHeader>
            <DialogTitle className="font-display">
              {tr("Add new team")}
            </DialogTitle>
            <DialogDescription>{tr("Create a new team.")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col w-5/6">
            <form onSubmit={handleCreateTeam} className="flex flex-col">
              <Input
                id="team-name"
                type="string"
                placeholder={tr("Enter team name")}
                className="w-96 font-body"
                onChange={(event) => setTeamName(event.target.value)}
                value={teamName}
              />
              <div className="py-2" />
              <div className="flex flex-row gap-2">
                <Button
                  variant="outline"
                  type="submit"
                  className="w-fit"
                  loading={createTeam.isPending}
                  disabled={createTeam.isPending || teamName.length === 0}
                >
                  {tr("Create Team")}
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  className="w-fit"
                  onClick={() => setDialogOpen(false)}
                >
                  {tr("Cancel")}
                </Button>
              </div>
              <div className="py-2" />
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CreateTeam;
