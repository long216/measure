"use client";

import { useTranslate } from "@/app/i18n/provider";
import { Plus } from "lucide-react";
import React, { SubmitEventHandler, useState } from "react";
import { App } from "../api/api_calls";
import { useCreateAppMutation } from "../query/hooks";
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

interface CreateAppProps {
  disabled: boolean;
  teamId: string;
  onSuccess?: (app: App) => void;
}
const CreateApp: React.FC<CreateAppProps> = ({
  teamId,
  onSuccess,
  disabled = false,
}) => {
  const tr = useTranslate();

  const createApp = useCreateAppMutation();

  const [appName, setAppName] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleCreateApp: SubmitEventHandler = async (event) => {
    event.preventDefault();

    if (appName === "") {
      return;
    }

    try {
      const app = await createApp.mutateAsync({ teamId, appName });
      setAppName("");
      setDialogOpen(false);
      toastPositive(tr("App {0} has been created", app?.name));
      if (onSuccess && app) {
        onSuccess(app);
      }
    } catch (error) {
      setAppName("");
      toastNegative(
        tr(
          "Error creating app: {0}",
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
        <Plus /> {tr("Create App")}
      </Button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-background text-foreground">
          <DialogHeader>
            <DialogTitle className="font-display">
              {tr("Add new app")}
            </DialogTitle>
            <DialogDescription>
              {tr("Create a new app for this team.")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col w-5/6">
            <form onSubmit={handleCreateApp} className="flex flex-col">
              <Input
                id="app-name"
                type="string"
                placeholder={tr("Enter app name")}
                maxLength={256}
                className="w-96 font-body"
                value={appName}
                onChange={(event) => setAppName(event.target.value)}
              />
              <div className="py-2" />
              <div className="flex flex-row gap-2">
                <Button
                  variant="outline"
                  type="submit"
                  className="w-fit"
                  loading={createApp.isPending}
                  disabled={createApp.isPending || appName.length === 0}
                >
                  {tr("Create App")}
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

export default CreateApp;
