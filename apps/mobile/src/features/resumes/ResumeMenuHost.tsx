import {
  useDeleteResume,
  useDuplicateResume,
  useRenameResume,
  useSetResumeAsBase,
} from '@/data/queries';
import { useAiReportStore } from '@/features/aiReport';
import { useTheme } from '@/theme';
import { Sheet } from '@/ui/Sheet';

import { ResumeMenuSheetBody } from './components/ResumeMenuSheetBody';
import { useResumesActions } from './hooks/useResumesActions';
import { useShareDocument } from './hooks/useShareDocument';
import { useResumesStore, type ResumeSurface } from './resumesStore';
import { ACTION_FAILED } from '@/ui/Toast';

export type ResumeMenuHostProps = {
  /**
   * Which mount this is. The tabs layout hosts one for the library; the editor hosts its own,
   * because a pushed screen sits above the tabs layout and would cover the sheet raised there.
   * Only the mount matching the store's `menuSurface` renders.
   */
  surface?: ResumeSurface;
};

/**
 * Mounts RESUMES 03 once, above the tab bar and the FAB, so its scrim dims the chrome — the
 * artboard draws the bottom nav before the scrim (1:2008 precedes 1:2019), the same z-order as
 * the filters sheet and the reverse of the create sheet.
 *
 * Renders from the store's snapshot rather than the query cache: the menu opens off a card
 * already on screen, and the snapshot keeps painting through the exit animation even while a
 * delete removes the document underneath it.
 *
 * Rename is a step of this sheet rather than a screen of its own (V2 §7.11 — it is a title edit).
 * That step holds the sheet's one text field, so the sheet rises with the keyboard on iOS.
 */
const DUPLICATED = 'Duplicated';
const SET_AS_BASE = 'Set as your base resume';
const DELETE_FAILED = 'Couldn’t delete that. Try again.';

export function ResumeMenuHost({ surface = 'tabs' }: ResumeMenuHostProps) {
  const { sizes } = useTheme();

  const open = useResumesStore((state) => state.menuOpen);
  const resume = useResumesStore((state) => state.menuResume);
  const step = useResumesStore((state) => state.menuStep);
  const menuSurface = useResumesStore((state) => state.menuSurface);
  const closeMenu = useResumesStore((state) => state.closeMenu);
  const showToast = useResumesStore((state) => state.showToast);
  const requestRename = useResumesStore((state) => state.requestRename);
  const cancelRename = useResumesStore((state) => state.cancelRename);
  const requestDelete = useResumesStore((state) => state.requestDelete);
  const cancelDelete = useResumesStore((state) => state.cancelDelete);

  const actions = useResumesActions();
  const duplicate = useDuplicateResume();
  const setAsBase = useSetResumeAsBase();
  const rename = useRenameResume();
  const remove = useDeleteResume();
  // Hooks run before the guard below — `useShareDocument` is a mutation, so an empty id is
  // simply never fired.
  const share = useShareDocument(resume?.id ?? '', menuSurface);
  const openReport = useAiReportStore((state) => state.openReport);

  if (!resume || menuSurface !== surface) return null;

  const closeAnd = (navigate: () => void) => () => {
    closeMenu();
    navigate();
  };

  return (
    <Sheet
      open={open}
      onClose={closeMenu}
      // Back from rename or the delete question returns to the actions, as their Cancel does.
      onBackStep={() => {
        if (step === 'actions') return false;
        if (step === 'rename') cancelRename();
        else cancelDelete();
        return true;
      }}
      // The confirm and rename steps are much shorter; changing the floor morphs the sheet height
      // on the UI thread, the same move as the create sheet's 600 → 555.
      height={step === 'actions' ? sizes.sheetResumeMenuHeight : sizes.sheetPickerHeight}
      // Only the rename step holds a field, so the keyboard lift mounts only for that step.
      avoidKeyboard={step === 'rename'}
      accessibilityLabel={`Actions for ${resume.title}`}
    >
      <ResumeMenuSheetBody
        resume={resume}
        step={step}
        deleting={remove.isPending}
        renaming={rename.isPending}
        onRename={requestRename}
        onSubmitRename={(title) => {
          // A failed rename keeps the sheet and what was typed, and says so (audit L10).
          rename.mutate(
            { id: resume.id, title },
            {
              onSuccess: closeMenu,
              onError: () => showToast(ACTION_FAILED, menuSurface, 'error'),
            },
          );
        }}
        onCancelRename={cancelRename}
        onDuplicate={() => {
          // Said either way (UX audit F1, F2): the copy lands at the top of the list, unseen.
          duplicate.mutate(resume.id, {
            onSuccess: () => showToast(DUPLICATED, menuSurface),
            onError: () => showToast(ACTION_FAILED, menuSurface, 'error'),
          });
          closeMenu();
        }}
        onTailor={closeAnd(() => actions.tailorResume(resume))}
        onSetAsBase={() => {
          setAsBase.mutate(resume.id, {
            onSuccess: () => showToast(SET_AS_BASE, menuSurface),
            onError: () => showToast(ACTION_FAILED, menuSurface, 'error'),
          });
          closeMenu();
        }}
        onDownload={closeAnd(() => actions.downloadResume(resume, menuSurface))}
        onShare={closeAnd(share.share)}
        onReport={closeAnd(() =>
          openReport({
            surface: resume.docType === 'cover_letter' ? 'cover_letter' : 'resume',
            ref: resume.id,
            title: resume.title,
          }),
        )}
        onRequestDelete={requestDelete}
        onConfirmDelete={() => {
          remove.mutate(resume.id, {
            onSuccess: closeMenu,
            onError: () => showToast(DELETE_FAILED, menuSurface, 'error'),
          });
        }}
        onCancelDelete={cancelDelete}
      />
    </Sheet>
  );
}
