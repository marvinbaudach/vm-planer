import { collectionOf, collectionText, type Project } from "@vm-planner/wall";
import { currentLang } from "./lang.ts";

/** The guideline in force: the user's own text, else the active collection's example in the page's language. */
export const resolveGuideline = (
  guideline: string | null,
  project: Pick<Project, "collectionId">,
): string =>
  guideline ?? collectionText(collectionOf(project), currentLang()).guideline;
