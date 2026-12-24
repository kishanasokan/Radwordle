'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { FEATURED_GUESSES, type useFeaturedGame } from '@/hooks/useFeaturedGame';
import { useSound } from '@/hooks/useSound';
import type { Condition } from '@/lib/supabase';
import Button from '../ui/Button';
import Panel from '../ui/Panel';

const MATCHES = 8;
const ERRORS = {
  unlisted: 'Please choose a diagnosis from the list',
  repeat: 'You’ve already guessed that',
};

interface GuessBarProps {
  conditions: Condition[];
  /** 1 to 6: the guess the player is about to make. */
  guessNumber: number;
  /** The names guessed so far, oldest first. */
  guessed: string[];
  isGuessed: (name: string) => boolean;
  onGuess: ReturnType<typeof useFeaturedGame>['submitGuess'];
}

/** Where the player types a diagnosis and sends it (FEATURED_PLAN.md §6.7). The list opens upward. */
export default function GuessBar({ conditions, guessNumber, guessed, isGuessed, onGuess }: GuessBarProps) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const { play } = useSound();

  // Names that start with the text come first. Otherwise a short name could be cut off by longer ones that contain it.
  const matches = useMemo(() => {
    const search = text.trim().toLowerCase();
    if (!search) return [];
    const found = conditions.filter(({ name }) => name.toLowerCase().includes(search));
    const starts = ({ name }: Condition) => name.toLowerCase().startsWith(search);
    return [...found.filter(starts), ...found.filter((condition) => !starts(condition))].slice(0, MATCHES);
  }, [conditions, text]);
  const showList = open && matches.length > 0;

  useEffect(() => {
    if (active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const choose = (name: string) => {
    if (isGuessed(name)) return;
    play('tap');
    setText(name);
    close();
  };

  const submit = () => {
    const result = onGuess(text);
    if (!result) return;
    close();
    if (result === 'unlisted' || result === 'repeat') return setError(ERRORS[result]);
    setText('');
    // Puts the phone's keyboard away, so the player sees the result and the new clue
    if (window.matchMedia('(pointer: coarse)').matches) input.current?.blur();
  };

  /** The next name up or down that can still be picked. */
  const step = (by: 1 | -1) => {
    let next = active + by;
    while (matches[next] && isGuessed(matches[next].name)) next += by;
    if (matches[next] || next === -1) setActive(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (showList && matches[active]) choose(matches[active].name);
      else submit();
    } else if (event.key === 'Escape') close();
    else if (showList && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      step(event.key === 'ArrowDown' ? 1 : -1);
    }
  };

  // Without this, pressing the button would close the phone's keyboard, and the button could move away before the tap ends
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  const position = 'absolute inset-x-0 bottom-full mb-1.5 z-50';
  return (
    <div className="relative">
      <div className="flex items-baseline justify-between gap-3 mb-1.5 text-[13px] sm:text-[14px] leading-[1.2] font-semibold text-muted">
        <label htmlFor={`${id}-input`} className="flex-shrink-0">
          Guess {guessNumber}/{FEATURED_GUESSES}
          {guessNumber === FEATURED_GUESSES && ' · last guess'}
        </label>
        {error ? (
          <span id={`${id}-error`} role="alert" className="text-right text-[#ffb4a8]">
            {error}
          </span>
        ) : (
          // On phones the bubbles don't name the guesses. Newest first, as they are cut off at the end
          guessed.length > 0 && <span className="sm:hidden truncate font-medium">Tried: {[...guessed].reverse().join(', ')}</span>
        )}
      </div>

      {showList && (
        <Panel floating className={`overflow-hidden ${position}`}>
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label="Diagnoses"
            onMouseDown={keepFocus}
            // On phones at most 45% of what the keyboard leaves, so the picture stays in sight
            className="max-h-[232px] max-sm:max-h-[min(232px,var(--visible-height,var(--full-vh))*0.45)] p-1.5 overflow-y-auto overscroll-contain"
          >
            {matches.map(({ id: conditionId, name }, i) => {
              const used = isGuessed(name);
              return (
                <li
                  key={conditionId}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={used}
                  onClick={() => choose(name)}
                  className={
                    'flex items-center justify-between gap-3 min-h-11 px-3 py-2 rounded-[10px] text-[15px] leading-snug font-medium ' +
                    `${used ? 'text-dim' : 'cursor-pointer hover:bg-hover'} ${i === active ? 'bg-hover' : ''}`
                  }
                >
                  {name}
                  {used && <span className="flex-shrink-0 text-[12px]">Already guessed</span>}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      {open && text.trim() && !matches.length && (
        <Panel floating role="status" className={`px-[18px] py-3 text-[15px] text-muted ${position}`}>
          No matching diagnosis
        </Panel>
      )}

      <div className="flex items-center gap-2 h-[52px] sm:h-[60px] pl-4 pr-1 sm:pl-5 sm:pr-1.5 rounded-2xl bg-[#f3f6fc] outline-amber has-[input:focus-visible]:outline-3">
        <input
          ref={input}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${id}-${active}` : undefined}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder="Diagnosis..."
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActive(-1);
            setError('');
          }}
          onKeyDown={onKeyDown}
          onBlur={close}
          className="flex-1 min-w-0 h-full bg-transparent outline-none text-[16px] sm:text-[18px] font-medium text-ground placeholder:text-slate-500"
        />
        <Button size="sm" onClick={submit} onMouseDown={keepFocus} className="sm:hidden">
          <span className="px-1 text-[16px] font-extrabold">Submit</span>
        </Button>
        <Button onClick={submit} onMouseDown={keepFocus} className="max-sm:hidden">
          <span className="px-2 text-[18px] font-extrabold">Submit</span>
        </Button>
      </div>
    </div>
  );
}
