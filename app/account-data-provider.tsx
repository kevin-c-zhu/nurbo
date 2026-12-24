"use client";

// The student's profile, relationships, email rules, signature and flag
// settings, saved to their account so they follow the student to any browser
// and stay private on shared computers. This provider lives in the layout the app's pages
// share (app/(app)/layout.tsx), which reads them from the database, so the
// pages have them right away. The API routes it calls are /api/profile,
// /api/relationships, /api/email-rules, /api/email-signature and
// /api/flag-settings.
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
import { readEmailRules } from "../lib/email-rules";
import { readFlagSettings, type FlagSettings } from "../lib/flag-settings";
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
  // The rules from the Settings page for every email Nurbo writes.
  emailRules: string[];
  // Changes the rules on screen right away and saves them to the account.
  // The change gets the latest rules, so write it like a setState updater; it
  // can throw an Error to refuse. If the save fails, the rules on screen go
  // back to the saved ones. Either way, it throws an Error with a message to
  // show.
  saveEmailRules: (change: (rules: string[]) => string[]) => Promise<void>;
  // The signature's HTML from the Settings page, added below every email
  // sent. Empty means none.
  emailSignature: string;
  // Saves to the account and returns the signature as saved, cleaned by the
  // server. Throws an Error with a message to show if it can't.
  saveEmailSignature: (signature: string) => Promise<string>;
  // When the Relationships page flags people, from the Settings page.
  flagSettings: FlagSettings;
  // Changes the settings on screen right away and saves them to the account.
  // If the save fails, the settings on screen go back to the saved ones and it
  // throws an Error with a message to show.
  saveFlagSettings: (change: Partial<FlagSettings>) => Promise<void>;
};

const AccountDataContext = createContext<AccountData | null>(null);

// Coming back to the tab checks for changes made elsewhere, at most this often.
const REFRESH_GAP_MS = 5000;

// Where the profile and relationships were saved in the browser before they
// were saved to accounts. The keys keep the app's old name, Jetwork, because
// that's where those old copies are; renaming them would lose the copies.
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
    throw new Error("Couldn't reach Nurbo to save your profile. Check your connection and try again.");
  }

  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    throw new Error(readError(data, "Couldn't save your profile. Please try again."));
  }
}

// Returns the rules as saved, tidied up by the server.
async function putEmailRules(rules: string[]): Promise<string[]> {
  let response: Response;
  try {
    response = await fetch("/api/email-rules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules }),
    });
  } catch {
    throw new Error("Couldn't reach Nurbo to save your rules. Check your connection and try again.");
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(readError(data, "Couldn't save your rules. Please try again."));
  }
  return (isRecord(data) && readEmailRules(data.rules)) || rules;
}

// Returns the signature as saved, cleaned by the server.
async function putEmailSignature(signature: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/email-signature", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signature }),
    });
  } catch {
    throw new Error(
      "Couldn't reach Nurbo to save your signature. Check your connection and try again.",
    );
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !isRecord(data) || typeof data.signature !== "string") {
    throw new Error(readError(data, "Couldn't save your signature. Please try again."));
  }
  return data.signature;
}

// Returns the settings as saved.
async function putFlagSettings(settings: FlagSettings): Promise<FlagSettings> {
  let response: Response;
  try {
    response = await fetch("/api/flag-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
  } catch {
    throw new Error(
      "Couldn't reach Nurbo to save your flag settings. Check your connection and try again.",
    );
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(readError(data, "Couldn't save your flag settings. Please try again."));
  }
  return readFlagSettings(data) ?? settings;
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
  initialEmailRules,
  initialEmailSignature,
  initialFlagSettings,
  children,
}: {
  initialProfile: StudentProfile;
  initialRelationships: RelationshipList;
  initialEmailRules: string[];
  initialEmailSignature: string;
  initialFlagSettings: FlagSettings;
  children: ReactNode;
}) {
  const { showMessage, showError } = useMessageBar();
  const [profile, setProfile] = useState(initialProfile);
  const [profileRevision, setProfileRevision] = useState(0);
  // Counts profile saves, so a refresh that started before one is ignored.
  const profileSavesRef = useRef(0);
  const [relationships, setRelationships] = useState(initialRelationships.rows);
  const [emailRules, setEmailRules] = useState(initialEmailRules);
  // The rules on screen, including changes still saving, for the next change
  // to start from.
  const emailRulesRef = useRef(initialEmailRules);
  // The rules as last saved or loaded, to go back to if a save fails.
  const savedEmailRulesRef = useRef(initialEmailRules);
  // Counts rule changes, so only the latest one's result is shown, and a
  // refresh that started before one is ignored.
  const emailRuleSavesRef = useRef(0);
  // Each save waits for the one before, so they reach the server in order.
  // Changes can come quickly, like deleting a few rules in a row.
  const emailRuleQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [emailSignature, setEmailSignature] = useState(initialEmailSignature);
  // Counts signature saves, so a refresh that started before one is ignored.
  const signatureSavesRef = useRef(0);
  // Like the email rules: the settings on screen, the settings as last saved
  // or loaded, a count of changes, and a queue that sends saves in order.
  const [flagSettings, setFlagSettings] = useState(initialFlagSettings);
  const flagSettingsRef = useRef(initialFlagSettings);
  const savedFlagSettingsRef = useRef(initialFlagSettings);
  const flagSettingSavesRef = useRef(0);
  const flagSettingQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [saver] = useState(() =>
    createRelationshipSaver(initialRelationships, {
      onChange: setRelationships,
      onRetrying: () =>
        showError(
          "Couldn't save your latest changes to Relationships. Nurbo will keep trying, so keep this tab open.",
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

  const saveEmailSignature = useCallback(async (next: string) => {
    signatureSavesRef.current += 1;
    const saved = await putEmailSignature(next);
    setEmailSignature(saved);
    return saved;
  }, []);

  const saveEmailRules = useCallback((change: (rules: string[]) => string[]) => {
    let next: string[];
    try {
      next = change(emailRulesRef.current);
    } catch (error: unknown) {
      return Promise.reject(error);
    }
    const save = ++emailRuleSavesRef.current;
    emailRulesRef.current = next;
    setEmailRules(next);

    // Shows how the save turned out, unless a later change has put newer
    // rules on screen since.
    function show(rules: string[]) {
      if (save !== emailRuleSavesRef.current) return;
      emailRulesRef.current = rules;
      setEmailRules(rules);
    }

    const result = emailRuleQueueRef.current.then(async () => {
      try {
        savedEmailRulesRef.current = await putEmailRules(next);
        show(savedEmailRulesRef.current);
      } catch (error: unknown) {
        show(savedEmailRulesRef.current);
        throw error;
      }
    });
    // A failed save doesn't stop the ones after it.
    emailRuleQueueRef.current = result.catch(() => {});
    return result;
  }, []);

  const saveFlagSettings = useCallback((change: Partial<FlagSettings>) => {
    const next = { ...flagSettingsRef.current, ...change };
    const save = ++flagSettingSavesRef.current;
    flagSettingsRef.current = next;
    setFlagSettings(next);

    // Shows how the save turned out, unless a later change has put newer
    // settings on screen since.
    function show(settings: FlagSettings) {
      if (save !== flagSettingSavesRef.current) return;
      flagSettingsRef.current = settings;
      setFlagSettings(settings);
    }

    const result = flagSettingQueueRef.current.then(async () => {
      try {
        savedFlagSettingsRef.current = await putFlagSettings(next);
        show(savedFlagSettingsRef.current);
      } catch (error: unknown) {
        show(savedFlagSettingsRef.current);
        throw error;
      }
    });
    // A failed save doesn't stop the ones after it.
    flagSettingQueueRef.current = result.catch(() => {});
    return result;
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

    async function refreshEmailRules() {
      const saves = emailRuleSavesRef.current;
      try {
        const response = await fetch("/api/email-rules", { cache: "no-store" });
        const data: unknown = await response.json();
        const rules = isRecord(data) ? readEmailRules(data.rules) : null;
        if (response.ok && rules && saves === emailRuleSavesRef.current) {
          emailRulesRef.current = rules;
          savedEmailRulesRef.current = rules;
          setEmailRules(rules);
        }
      } catch {}
    }

    async function refreshEmailSignature() {
      const saves = signatureSavesRef.current;
      try {
        const response = await fetch("/api/email-signature", { cache: "no-store" });
        const data: unknown = await response.json();
        if (
          response.ok &&
          isRecord(data) &&
          typeof data.signature === "string" &&
          saves === signatureSavesRef.current
        ) {
          setEmailSignature(data.signature);
        }
      } catch {}
    }

    async function refreshFlagSettings() {
      const saves = flagSettingSavesRef.current;
      try {
        const response = await fetch("/api/flag-settings", { cache: "no-store" });
        const settings = readFlagSettings(await response.json());
        if (response.ok && settings && saves === flagSettingSavesRef.current) {
          flagSettingsRef.current = settings;
          savedFlagSettingsRef.current = settings;
          setFlagSettings(settings);
        }
      } catch {}
    }

    function refresh() {
      if (Date.now() - lastRefresh < REFRESH_GAP_MS) return;
      lastRefresh = Date.now();
      void saver.refresh();
      void refreshProfile();
      void refreshEmailRules();
      void refreshEmailSignature();
      void refreshFlagSettings();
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
      emailRules,
      saveEmailRules,
      emailSignature,
      saveEmailSignature,
      flagSettings,
      saveFlagSettings,
    }),
    [
      profile,
      profileRevision,
      saveProfile,
      relationships,
      saver,
      emailRules,
      saveEmailRules,
      emailSignature,
      saveEmailSignature,
      flagSettings,
      saveFlagSettings,
    ],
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
