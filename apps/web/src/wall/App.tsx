import {
  ALL_PRODUCTS,
  collectionOf,
  maxReachableStep,
  reasonFor,
  renderKind,
  shownVersion,
} from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { useStore, type StoreApi } from "zustand";
import { appImages, appStore } from "./app-store.ts";
import { blockedReason } from "./blocked.ts";
import {
  arrangementOf,
  sameArrangement,
  startingArrangement,
} from "./history.ts";
import { Footer } from "./Footer.tsx";
import { Header } from "./Header.tsx";
import { LAYOUT_VARS } from "./layout-vars.ts";
import type { ImageStore } from "./images/image-store.ts";
import { useImageUrl } from "./images/useImageUrl.ts";
import { RenderAnnouncer, RenderPill } from "./RenderPill.tsx";
import { renderedVersion, unrendered } from "./rendered.ts";
import { Sidebar } from "./Sidebar.tsx";
import { errorMessage } from "./messages.ts";
import { Stage } from "./Stage.tsx";
import { choiceLocked } from "./step1/choice.ts";
import { ErrorLine } from "./step1/ErrorLine.tsx";
import { Step1Panel } from "./step1/Step1Panel.tsx";
import { Step1Stage } from "./step1/Step1Stage.tsx";
import type { Held } from "./step2/held.ts";
import { undressedCount, undressedHint } from "./step2/dressing.ts";
import { noticeText } from "./step2/labels.ts";
import { SelectionBar } from "./step2/SelectionBar.tsx";
import { useStep2Keys } from "./step2/useStep2Keys.ts";
import { Step2Panel } from "./step2/Step2Panel.tsx";
import { Step2Stage } from "./step2/Step2Stage.tsx";
import { Step3Panel } from "./step3/Step3Panel.tsx";
import { Step3Stage } from "./step3/Step3Stage.tsx";
import { StepBar } from "./StepBar.tsx";
import { stepInfo } from "./steps.ts";
import { APP_TEXT } from "./text.ts";
import { useLang } from "./lang.ts";
import { resolveSelection, type WallState } from "./store.ts";
import type { Activity } from "./store-types.ts";

type Props = {
  /** Tests pass their own store and image store; the page uses the persisted ones. */
  readonly store?: StoreApi<WallState>;
  readonly images?: ImageStore;
};

/** The only component that reads the store; everything below gets plain props. */
export function App({
  store = appStore,
  images = appImages,
}: Props): ReactElement {
  const lang = useLang();
  const state = useStore(store);
  const mainRef = useRef<HTMLElement>(null);
  const { step, project } = state;
  const info = stepInfo(step);
  const reachable = maxReachableStep(project);
  // «Weiter» in step 2 renders an arrangement no version shows yet; the step bar only moves.
  const rendersOnNext =
    step === 2 &&
    state.renderActivity.status !== "running" &&
    // A stocking that is under way replaces the arrangement: its render would be for nothing.
    state.arrangeActivity.status !== "running" &&
    unrendered(project);
  const selection = resolveSelection(project, state.selection);
  const notice =
    state.notice === null ? null : noticeText(state.notice, ALL_PRODUCTS);
  // The bar's status block: the notice, and under it why the AI put the selected piece there.
  const reason =
    selection === null || selection.slotIndex === null
      ? undefined
      : reasonFor(project, {
          fixtureId: selection.fixtureId,
          slotIndex: selection.slotIndex,
        });
  const status =
    state.notice === null || notice === null
      ? null
      : { text: notice, kind: state.notice.kind };

  // The cleared photo whose original the toggle shows; a new cleared photo shows itself again.
  const [originalOf, setOriginalOf] = useState<string | null>(null);
  // The detected entry whose area and list row are highlighted, from either side.
  const [highlighted, setHighlighted] = useState<string | null>(null);
  // The collection product the pointer is on or drags: the sketch shows where it would land.
  const [held, setHeld] = useState<Held | null>(null);
  // A switch of the brand (also by undo or redo) unmounts the cards without their mouseleave or
  // blur, so the held product is dropped with it.
  const collectionId = collectionOf(project).id;
  const [heldIn, setHeldIn] = useState(collectionId);
  if (heldIn !== collectionId) {
    setHeldIn(collectionId);
    setHeld(null);
  }
  const showOriginal =
    project.clearedPhotoUrl !== null && originalOf === project.clearedPhotoUrl;

  const photo = useImageUrl(images, project.photoUrl);
  const cleared = useImageUrl(images, project.clearedPhotoUrl);
  const { photoMissing, clearedMissing } = state;
  useEffect(() => {
    if (photo.missing && project.photoUrl !== null) {
      photoMissing(project.photoUrl);
    }
  }, [photo.missing, project.photoUrl, photoMissing]);
  useEffect(() => {
    if (cleared.missing && project.clearedPhotoUrl !== null) {
      clearedMissing(project.clearedPhotoUrl);
    }
  }, [cleared.missing, project.clearedPhotoUrl, clearedMissing]);

  // A store that cannot be read is not a blob that is gone: nothing is reset, the page says so.
  // Step 2 shows only the cleared photo, so only its read failure counts there.
  const readFailed = photo.failed || cleared.failed;
  const photoActivity: Activity =
    readFailed && state.photoActivity.status === "idle"
      ? { status: "failed", code: "read" }
      : state.photoActivity;

  const shown = shownVersion(project.versions, state.shownVersionId);
  const render = useImageUrl(images, shown?.imageUrl ?? null);
  const { versionMissing } = state;
  useEffect(() => {
    if (render.missing && shown !== null) {
      versionMissing(shown.imageUrl);
    }
  }, [render.missing, shown, versionMissing]);

  // Escape in step 2 closes an open draft, else leaves the selection: nothing is selected afterwards. Not when another
  // control has used the key (a confirm prompt cancels itself) or an input method has (it ends
  // a composition). The bar's and the draft panel's controls go with the selection or the
  // draft, so a focus in either moves to the main area instead of falling to the page.
  const { select, cancelDraft } = state;
  const drafting = state.draft !== null;
  useEffect(() => {
    if (step !== 2) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing
      ) {
        return;
      }
      const inBar =
        event.target instanceof Element &&
        event.target.closest("[data-selection-bar], [data-draft-panel]") !==
          null;
      // A draft is closed before anything is deselected (nothing is selected while one is open).
      if (drafting) {
        cancelDraft();
      } else {
        select(null);
      }
      if (inBar) {
        mainRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [step, select, cancelDraft, drafting]);

  useStep2Keys({
    active: step === 2 && state.arrangeActivity.status !== "running",
    fixtures: project.fixtures,
    selection,
    onUndo: state.undo,
    onRedo: state.redo,
    onMove: state.moveFixture,
    onMoveY: state.moveFixtureY,
    onRemove: state.removeFixture,
  });

  const stageImage = showOriginal ? photo.url : (cleared.url ?? photo.url);
  const canChangeFrame = !choiceLocked(project, state.clearingActivity);

  const stage = (): ReactElement => {
    if (step === 1) {
      return (
        <Step1Stage
          project={project}
          imageUrl={stageImage}
          photoActivity={photoActivity}
          failedFromSample={state.photoFailedFromSample}
          detection={state.detectionActivity}
          highlighted={highlighted}
          onHighlight={setHighlighted}
          onToggleKeep={state.toggleKeep}
          clearing={state.clearingActivity.status === "running"}
          editable={canChangeFrame}
          onFile={(file) => {
            void state.choosePhoto(file);
          }}
          onSample={() => {
            void state.loadSample();
          }}
          onRetryRead={() => {
            if (photo.failed) {
              photo.retry();
            }
            if (cleared.failed) {
              cleared.retry();
            }
          }}
          onCommitRegion={(region) => {
            void state.commitRegion(region);
          }}
        />
      );
    }
    if (
      step === 2 &&
      project.clearedPhotoUrl !== null &&
      project.region !== null
    ) {
      return (
        <>
          <Step2Stage
            imageUrl={cleared.url}
            region={project.region}
            project={project}
            onSign={state.setSign}
            light={project.light}
            fixtures={project.fixtures}
            products={ALL_PRODUCTS}
            selection={selection}
            draft={state.draft}
            onPlaceDraft={state.placeDraft}
            held={held}
            arranging={state.arrangeActivity.status === "running"}
            onCancelArrange={state.cancelArrange}
            landings={state.arrangeLandings}
            refusal={
              state.notice?.kind === "refused"
                ? { at: state.notice.at, flash: state.notice.flash }
                : null
            }
            onHold={setHeld}
            onSelect={state.select}
            onPlace={state.placeProduct}
            onMoveGarment={state.moveGarment}
            onClear={state.clearSlot}
            onQuantity={state.setQuantity}
            onMove={state.moveFixture}
            onMoveY={state.moveFixtureY}
            onHeight={state.setFixtureHeight}
            onColumns={state.setFixtureColumns}
          />
          <SelectionBar
            fixtures={project.fixtures}
            products={ALL_PRODUCTS}
            selection={selection}
            notice={status}
            reason={reason ?? null}
            canUndo={state.history.past.length > 0}
            canRedo={state.history.future.length > 0}
            onUndo={state.undo}
            onRedo={state.redo}
            locked={state.arrangeActivity.status === "running"}
            drafting={state.draft !== null}
            actions={{
              onMove: state.moveFixture,
              onMoveY: state.moveFixtureY,
              onHeight: state.setFixtureHeight,
              onColumns: state.setFixtureColumns,
              onDepth: state.setFixtureDepth,
              onFinish: state.setFixtureFinish,
              onRemove: state.removeFixture,
              onDisplay: state.setDisplay,
              onQuantity: state.setQuantity,
              onClear: state.clearSlot,
            }}
          />
          {cleared.failed ? (
            <ErrorLine message={errorMessage("read")} onRetry={cleared.retry} />
          ) : null}
        </>
      );
    }
    if (step === 3 && project.clearedPhotoUrl !== null) {
      return (
        <>
          <Step3Stage
            clearedUrl={cleared.url}
            renderUrl={render.url}
            photoUrl={photo.url}
            hasRender={shown !== null}
            running={state.renderActivity.status === "running"}
            reveal={shown !== null && state.revealVersionId === shown.id}
            onRevealed={state.revealDone}
            clearedFailed={cleared.failed}
            region={project.region}
            fixtures={project.fixtures}
            figure={collectionOf(project).figure}
          />
          {cleared.failed || render.failed || photo.failed ? (
            <ErrorLine
              message={errorMessage("read")}
              onRetry={() => {
                if (photo.failed) {
                  photo.retry();
                }
                if (cleared.failed) {
                  cleared.retry();
                }
                if (render.failed) {
                  render.retry();
                }
              }}
            />
          ) : null}
        </>
      );
    }
    return <Stage emptyText={info.stageEmpty} />;
  };

  return (
    // The stage caps (`layout-vars.ts`) are the viewport height minus `--chrome` and their own extras.
    <div
      className={`flex min-h-screen flex-col bg-ground font-sans text-[14px] text-ink ${LAYOUT_VARS}`}
    >
      <RenderAnnouncer
        activity={state.renderActivity}
        ready={state.revealVersionId !== null}
        silent={step === 3}
      />
      <Header
        canStartOver={project.photoUrl !== null}
        busy={state.photoActivity.status === "running"}
        onStartOver={() => {
          state.startOver();
          mainRef.current?.focus();
        }}
        aside={
          step === 3 ? null : (
            <RenderPill
              activity={state.renderActivity}
              ready={state.revealVersionId !== null}
              failedUnseen={state.failureUnseen}
              canView={reachable >= 3}
              onView={() => {
                state.goToStep(3);
              }}
            />
          )
        }
      >
        <StepBar
          current={step}
          reachable={reachable}
          onSelect={state.goToStep}
        />
      </Header>
      <div className="flex flex-1 flex-wrap">
        <main
          ref={mainRef}
          tabIndex={-1}
          className="flex-[999_1_560px] px-5 py-3 outline-none"
        >
          {stage()}
        </main>
        <Sidebar
          // A new step starts at the top of the sidebar, not where the last one was scrolled to.
          key={step}
          heading={info.label}
          intro={info.intro}
          scrollsInside
          pinnedBottom={step === 1}
        >
          {step === 1 ? (
            <Step1Panel
              project={project}
              notice={notice}
              photoActivity={photoActivity}
              detection={state.detectionActivity}
              clearing={state.clearingActivity}
              showOriginal={showOriginal}
              highlighted={highlighted}
              onHighlight={setHighlighted}
              onToggleKeep={state.toggleKeep}
              onRemoveUnlisted={state.setRemoveUnlisted}
              onRerunDetection={() => {
                void state.runDetection();
              }}
              onClear={() => {
                void state.clearRegion();
              }}
              onCancelClear={state.cancelClear}
              onConfirmEmpty={state.confirmEmpty}
              onReset={state.resetCleared}
              onShowOriginal={(original) => {
                setOriginalOf(original ? project.clearedPhotoUrl : null);
              }}
              onWidthMeters={state.setWidthMeters}
            />
          ) : null}
          {step === 2 ? (
            <Step2Panel
              project={project}
              products={ALL_PRODUCTS}
              collection={collectionOf(project)}
              onCollection={state.chooseCollection}
              selection={selection}
              guideline={state.guideline}
              arrangeActivity={state.arrangeActivity}
              onGuideline={state.setGuideline}
              onArrange={() => {
                void state.arrange();
              }}
              draft={state.draft}
              onAdd={state.startDraft}
              onDraftChange={state.changeDraft}
              // The buttons go with the draft, and the focus would fall to the page: it stays in the main area.
              onDraftPlace={() => {
                state.placeDraft();
                mainRef.current?.focus();
              }}
              onDraftCancel={() => {
                state.cancelDraft();
                mainRef.current?.focus();
              }}
              onPlace={state.placeProduct}
              onPlaceNext={state.placeNext}
              onSelect={state.select}
              onHold={setHeld}
              onLight={state.setLight}
              onSign={state.setSign}
              canReset={
                !sameArrangement(
                  arrangementOf(project),
                  startingArrangement(project),
                )
              }
              onReset={state.resetArrangement}
            />
          ) : null}
          {step === 3 ? (
            <Step3Panel
              project={project}
              rendering={state.renderActivity}
              videoing={state.videoActivity}
              checking={state.checkActivity}
              checkingId={state.checkingVersionId}
              images={images}
              shownId={shown?.id ?? null}
              renderUrl={render.url}
              clearedUrl={cleared.url}
              clearedFailed={
                project.clearedPhotoUrl === null ||
                cleared.failed ||
                cleared.missing
              }
              onRender={() => {
                void state.render();
              }}
              onCheck={(versionId) => {
                void state.checkVersion(versionId);
              }}
              onRenderCorrected={(versionId) => {
                void state.render({ correct: versionId });
              }}
              note={state.renderNote}
              onNote={state.setRenderNote}
              onCancel={state.cancelRender}
              onMakeVideo={(versionId) => {
                void state.makeVideo(versionId);
              }}
              onCancelVideo={state.cancelVideo}
              onShowVersion={(id) => {
                state.showVersion(id);
              }}
              onAdopt={(versionId) => {
                void state.adoptSetup(versionId).then(() => {
                  if (store.getState().step === 2) mainRef.current?.focus();
                });
              }}
            />
          ) : null}
        </Sidebar>
      </div>
      <Footer
        step={step}
        canNext={step < reachable}
        nextLabel={
          step !== 2 || renderKind(project) === null
            ? undefined
            : !rendersOnNext
              ? APP_TEXT[lang].toRender
              : renderKind(project) === "setup"
                ? APP_TEXT[lang].renderLayout
                : undefined
        }
        hint={
          blockedReason(project, step) ??
          (step === 2 ? undressedHint(undressedCount(project.fixtures)) : null)
        }
        onBack={state.back}
        onNext={() => {
          // An arrangement that has its render opens on that version, not on the newest.
          const rendered = step === 2 ? renderedVersion(project) : undefined;
          state.next();
          if (rendersOnNext) {
            void state.render();
          } else if (rendered !== undefined) {
            state.showVersion(rendered.id);
          }
        }}
      />
    </div>
  );
}
