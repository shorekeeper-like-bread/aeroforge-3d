import type { RefObject } from 'react';
import { useState } from 'react';
import { notify } from '../app/notices.ts';
import { BLANK_LOOP, BLANK_MISSION, TEMPLATES, programs, sourceOf, usePrograms } from '../app/programs.ts';

type Start = 'loop' | 'mission' | 'copy';

const KINDS: readonly { id: Start; label: string; hint: string }[] = [
  { id: 'loop', label: 'Low-level loop', hint: 'Read the gyro, write the motors. You stabilize the drone yourself.' },
  { id: 'mission', label: 'Autonomy mission', hint: 'The built-in stabilizer flies. You command speed, height and heading.' },
  { id: 'copy', label: 'Copy of the open program', hint: 'Continue from what is in the editor now.' },
];

/** Modal form for a new program file. */
export const NewProgram = ({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) => {
  const open = usePrograms((s) => s.open);
  const [start, setStart] = useState<Start>('loop');
  const [name, setName] = useState('');
  const create = (): void => {
    const source = start === 'loop' ? TEMPLATES[BLANK_LOOP]! : start === 'mission' ? BLANK_MISSION : sourceOf(open);
    const made = programs.create(name || (start === 'copy' ? open : 'My_Program'), source);
    setName('');
    notify(`${made} created. It is kept in this browser.`, 'ok');
  };
  return (
    <dialog ref={dialog} aria-labelledby="new-program" className="sheet" closedby="any" onClose={(e) => {
      if (e.currentTarget.returnValue === 'create') create();
      e.currentTarget.returnValue = '';
    }}>
      <form method="dialog" className="grid gap-4">
        <h1 id="new-program" className="font-display text-[19px] font-semibold text-ink-100">New program</h1>
        <label className="grid gap-1">
          <span className="text-ink-300">Name</span>
          <input className="field" autoFocus maxLength={60} placeholder={start === 'copy' ? open : 'My_Program'} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        </label>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-ink-300">Start from</legend>
          {KINDS.map((k) => (
            <label key={k.id} className="flex items-start gap-2.5 rounded-md border border-ink-700 px-3 py-2 has-checked:border-ink-300 has-checked:bg-ink-800">
              <input type="radio" name="start" className="mt-1" checked={start === k.id} onChange={() => setStart(k.id)} />
              <span>
                <span className="block font-medium text-ink-100">{k.label}</span>
                <span className="text-[13px] text-ink-300">{k.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className="h-8 rounded-md px-3 text-ink-300 [@media(hover:hover)]:hover:bg-ink-800">Cancel</button>
          <button type="submit" value="create" className="h-8 rounded-md bg-accent px-3 font-semibold text-ink-950">Create</button>
        </div>
      </form>
    </dialog>
  );
};

/** Asks before something the user wrote is thrown away. */
export const DiscardProgram = ({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) => {
  const open = usePrograms((s) => s.open);
  const template = open in TEMPLATES;
  return (
    <dialog ref={dialog} aria-labelledby="discard-program" className="sheet" closedby="any" onClose={(e) => {
      if (e.currentTarget.returnValue === 'discard') {
        programs.discard(open);
        notify(template ? `${open} is back to its original.` : `${open} deleted.`, 'ok');
      }
      e.currentTarget.returnValue = '';
    }}>
      <form method="dialog" className="grid gap-4">
        <h1 id="discard-program" className="font-display text-[19px] font-semibold text-ink-100">{template ? 'Go back to the original?' : 'Delete this program?'}</h1>
        <p className="text-ink-300">
          {template ? <>Your changes to <b className="font-medium text-ink-100">{open}</b> will be lost.</> : <><b className="font-medium text-ink-100">{open}</b> will be deleted from this browser.</>} Save it as a file first if you may need it again.
        </p>
        <div className="flex justify-end gap-2">
          <button type="submit" value="discard" className="h-8 rounded-md border border-bad/60 px-3 text-bad [@media(hover:hover)]:hover:bg-bad/15">{template ? 'Discard my changes' : 'Delete'}</button>
          <button type="submit" value="keep" autoFocus className="h-8 rounded-md border border-ink-600 bg-ink-800 px-3 text-ink-100">Keep it</button>
        </div>
      </form>
    </dialog>
  );
};
