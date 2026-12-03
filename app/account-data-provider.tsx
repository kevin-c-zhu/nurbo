"use client";

// The student's profile and relationships, saved to their account so they
// follow the student to any browser and stay private on shared computers.
// This provider lives in the layout the app's pages share
// (app/(app)/layout.tsx), which reads both from the database, so the pages
// have them right away. The API routes it calls are /api/profile and
// /api/relationships.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMessageBar } from "../components/message-bar";
import { isRecord } from "../lib/people";
import { isProfileEmpty, readStudentProfile, type StudentProfile } from "../lib/profile";
import { createRelationshipSaver, type Change } from "../lib/relationship-saver";
import { readRelationships, type Relationship, type RelationshipList } from "../lib/relationships";

type AccountData = {
  profile: StudentProfile;
  // Goes up when the profile is replaced by something other than the Profile
  // form's own Save, so the form can start over from it.
  profileRevision: number;
  // Saves to the account. Throws an Error with a message to show if it can't.
  saveProfile: (profile: StudentProfile) => Promise<void>;
  relationships: Relationship[];
  // Changes the list on screen right away and saves it shortly after. The
  // change gets the latest list, so write it like a setState updater.
  updateRelationships: (change: Change) => void;
};

const AccountDataContext = createContext<AccountData | null>(null);

// Coming back to the tab checks for changes made elsewhere, at most this often.
const REFRESH_GAP_MS = 5000;

// Where the profile and relationships were saved in the browser before they
// were saved to accounts.
const BROWSER_PROFILE_KEY = "jetwork.student-profile";
const BROWSER_RELATIONSHIPS_KEY = "jetwork.relationships";

function readError(data: unknown, fallback: string): string {
  return isRecord(data) && typeof data.error === "string" ? data.error : fallback;
}

async function putProfile(profile: StudentProfile): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
  } catch {
    throw new Error("Couldn't reach Jetwork to save your profile. Check your connection and try again.");
  }

  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    throw new Error(readError(data, "Couldn't save your profile. Please try again."));
  }
}

// What the browser saved under a key, parsed, or undefined if nothing was
// saved (or the browser won't say).
function readBrowserValue(key: string): unknown {
  try {
    const saved = window.localStorage.getItem(key);
    return saved === null ? undefined : JSON.parse(saved);
  } catch {
    return undefined;
  }
}

function removeBrowserValue(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {}
}

export function AccountDataProvider({
  initialProfile,
  initialRelationships,
  children,
}: {
  initialProfile: StudentProfile;
  initialRelationships: RelationshipList;
  children: ReactNode;
}) {
  const { showMessage, showError } = useMessageBar();
  const [profile, setProfile] = useState(initialProfile);
  const [profileRevision, setProfileRevision] = useState(0);
  // Counts profile saves, so a refresh that started before one is ignored.
  const profileSavesRef = useRef(0);
  const [relationships, setRelationships] = useState(initialRelationships.rows);

  const [saver] = useState(() =>
    createRelationshipSaver(initialRelationships, {
      onChange: setRelationships,
      onRetrying: () =>
        showError(
          "Couldn't save your latest changes to Relationships. Jetwork will keep trying, so keep this tab open.",
        ),
      onRecovered: () => showMessage("Your changes to Relationships are saved."),
      onRefused: showError,
    }),
  );

  const saveProfile = useCallback(async (next: StudentProfile) => {
    profileSavesRef.current += 1;
    await putProfile(next);
    setProfile(next);
  }, []);

  // Saves waiting edits when the student leaves the tab, warns before closing
  // it while they're still saving, and checks for changes made elsewhere when
  // the student comes back.
  useEffect(() => {
    let lastRefresh = Date.now();

    async function refreshProfile() {
      const saves = profileSavesRef.current;
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const data: unknown = await response.json();
        if (response.ok && saves === profileSavesRef.current) {
          setProfile(readStudentProfile(data));
        }
      } catch {}
    }

    function refresh() {
      if (Date.now() - lastRefresh < REFRESH_GAP_MS) return;
      lastRefresh = Date.now();
      void saver.refresh();
      void refreshProfile();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") saver.saveNow();
      else refresh();
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (saver.hasUnsavedChanges()) event.preventDefault();
    }

    window.addEventListener("focus", refresh);
    window.addEventListener("online", saver.saveNow);
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", saver.saveNow);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [saver]);

  // Before profiles and relationships were saved to accounts, they were saved
  // in the browser. The first time a browser that has them loads the app,
  // they move into the signed-in account, unless it already has its own, and
  // are removed from the browser once that's done.
  useEffect(() => {
    const browserProfile = readBrowserValue(BROWSER_PROFILE_KEY);
    if (browserProfile !== undefined) {
      const moved = readStudentProfile(browserProfile);
      if (isProfileEmpty(initialProfile) && !isProfileEmpty(moved)) {
        putProfile(moved).then(
          () => {
            setProfile(moved);
            setProfileRevision((revision) => revision + 1);
            removeBrowserValue(BROWSER_PROFILE_KEY);
          },
          // Kept in the browser to try again next time.
          () => {},
        );
      } else {
        removeBrowserValue(BROWSER_PROFILE_KEY);
      }
    }

    const browserRelationships = readBrowserValue(BROWSER_RELATIONSHIPS_KEY);
    if (browserRelationships !== undefined) {
      const moved = readRelationships(browserRelationships);
      if (initialRelationships.rows.length === 0 && moved.length > 0) {
        // Checked again when saving, in case another tab saved a list first.
        saver.update(
          (rows) => (rows.length === 0 ? moved : rows),
          () => removeBrowserValue(BROWSER_RELATIONSHIPS_KEY),
        );
      } else {
        removeBrowserValue(BROWSER_RELATIONSHIPS_KEY);
      }
    }
  }, [initialProfile, initialRelationships, saver]);

  const value = useMemo(
    () => ({
      profile,
      profileRevision,
      saveProfile,
      relationships,
      updateRelationships: saver.update,
    }),
    [profile, profileRevision, saveProfile, relationships, saver],
  );

  return <AccountDataContext value={value}>{children}</AccountDataContext>;
}

export function useAccountData(): AccountData {
  const data = useContext(AccountDataContext);
  if (!data) {
    throw new Error("useAccountData must be used inside AccountDataProvider.");
  }
  return data;
}
