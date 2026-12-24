'use client';

import { useState, useEffect, useId, useRef, useMemo, useCallback } from 'react';
import { Send } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import { Condition } from '@/lib/supabase';
import Button from './ui/Button';
import Panel from './ui/Panel';

interface DiagnosisAutocompleteProps {
  conditions: Condition[];
  onSubmit: (diagnosis: string) => void;
  onDropdownStateChange: (isOpen: boolean) => void;
  previousGuesses?: string[];
  isMobile?: boolean;
  disabled?: boolean;
  /** When provided, shows the "Guess N / total" label: above the bar, or inside it on phones. */
  current?: number;
  total?: number;
}

// The phone bar keeps its earlier look until D06 (FEATURED_PLAN.md §11.5).
const ACCENT_STYLE = {
  background: 'linear-gradient(to bottom, var(--color-accent-light), var(--color-accent))',
  boxShadow: '0 4px 14px rgba(245, 158, 11, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.4)',
};

const PILL_STYLE = {
  background: 'linear-gradient(to bottom, rgba(255, 255, 255, 0.97), rgba(231, 237, 248, 0.95))',
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.7)',
};

export default function DiagnosisAutocomplete({
  conditions,
  onSubmit,
  onDropdownStateChange,
  previousGuesses = [],
  isMobile = false,
  disabled = false,
  current,
  total,
}: DiagnosisAutocompleteProps) {
  const [inputValue, setInputValue] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const { play } = useSound();

  // Create a Map of normalized condition names to original names for O(1) lookup
  const conditionNameMap = useMemo(() => {
    const map = new Map<string, string>();
    conditions.forEach(c => map.set(c.name.toLowerCase().trim(), c.name));
    return map;
  }, [conditions]);

  // Get the exact condition name with proper casing (returns null if not found)
  const getExactConditionName = useCallback((value: string): string | null => {
    return conditionNameMap.get(value.toLowerCase().trim()) ?? null;
  }, [conditionNameMap]);

  // Efficient search with memoization
  const filteredConditions = useMemo(() => {
    if (!inputValue.trim()) {
      return [];
    }

    const searchTerm = inputValue.toLowerCase().trim();

    // Filter conditions that match name only
    const matches = conditions.filter((condition) => {
      return condition.name.toLowerCase().includes(searchTerm);
    });

    // Limit to 40 results for performance
    return matches.slice(0, 40);
  }, [inputValue, conditions]);

  // Handle input change
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputValue(value);
    setIsOpen(value.trim().length > 0);
    setSelectedIndex(-1);
    // Clear validation error when user starts typing
    if (validationError) {
      setValidationError(null);
    }
  };

  // Check if a condition was previously guessed (case-insensitive)
  const isPreviouslyGuessed = (conditionName: string) => {
    const normalizedName = conditionName.toLowerCase().trim();
    return previousGuesses.some(
      guess => guess.toLowerCase().trim() === normalizedName
    );
  };

  // Handle option selection
  const handleSelectOption = (conditionName: string) => {
    // Prevent selection of previously guessed conditions
    if (isPreviouslyGuessed(conditionName)) {
      return;
    }

    play('tap');
    setInputValue(conditionName);
    setIsOpen(false);
    setSelectedIndex(-1);
    inputRef.current?.focus();
  };

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || filteredConditions.length === 0) {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        // Skip previously guessed items
        let nextIndex = selectedIndex + 1;
        while (
          nextIndex < filteredConditions.length &&
          isPreviouslyGuessed(filteredConditions[nextIndex].name)
        ) {
          nextIndex++;
        }
        if (nextIndex < filteredConditions.length) {
          setSelectedIndex(nextIndex);
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        // Skip previously guessed items
        let prevIndex = selectedIndex - 1;
        while (prevIndex >= 0 && isPreviouslyGuessed(filteredConditions[prevIndex].name)) {
          prevIndex--;
        }
        setSelectedIndex(prevIndex);
        break;
      case 'Enter':
        e.preventDefault();
        if (selectedIndex >= 0 && selectedIndex < filteredConditions.length) {
          const selectedCondition = filteredConditions[selectedIndex].name;
          if (!isPreviouslyGuessed(selectedCondition)) {
            handleSelectOption(selectedCondition);
          }
        } else {
          handleSubmit();
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        setSelectedIndex(-1);
        break;
    }
  };

  // Scroll selected item into view
  useEffect(() => {
    if (selectedIndex >= 0 && dropdownRef.current) {
      const selectedElement = dropdownRef.current.children[selectedIndex] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [selectedIndex]);

  // Notify parent component when dropdown state changes
  useEffect(() => {
    onDropdownStateChange(isOpen && filteredConditions.length > 0);
  }, [isOpen, filteredConditions.length, onDropdownStateChange]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setSelectedIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = () => {
    const trimmedValue = inputValue.trim();

    if (!trimmedValue) {
      return;
    }

    // Check if the input matches a valid condition from the list
    const exactConditionName = getExactConditionName(trimmedValue);

    if (!exactConditionName) {
      // Input doesn't match any valid condition
      setValidationError('Please select a diagnosis from the list');
      return;
    }

    // Check if already guessed
    if (isPreviouslyGuessed(exactConditionName)) {
      setValidationError('You have already guessed this diagnosis');
      return;
    }

    // Valid submission - use the exact condition name for consistency
    onSubmit(exactConditionName);
    setInputValue('');
    setIsOpen(false);
    setValidationError(null);
  };

  const showLabel = current != null && total != null;
  const errorId = `${id}-error`;
  const inputProps = {
    id: `${id}-input`,
    type: 'text',
    value: inputValue,
    onChange: handleInputChange,
    onKeyDown: handleKeyDown,
    disabled,
    placeholder: disabled ? 'Accept notice to play' : 'Diagnosis...',
    'aria-invalid': !!validationError,
    'aria-describedby': validationError ? errorId : undefined,
    autoComplete: 'off',
  };

  // The list opens upward. On desktop that is above the "Guess N / 5" line, where errors show too.
  const position = `absolute left-0 right-0 bottom-full z-50 ${isMobile ? 'mb-2.5' : 'mb-1.5'}`;
  const dropdown = isOpen && filteredConditions.length > 0 && (
    <Panel floating className={`overflow-hidden ${position}`}>
      <div ref={dropdownRef} className={`overflow-y-auto ${isMobile ? 'max-h-[220px]' : 'max-h-[280px] p-1.5'}`}>
        {filteredConditions.map((condition, index) => {
          const isDisabled = isPreviouslyGuessed(condition.name);

          return (
            <button
              key={condition.id}
              onClick={() => handleSelectOption(condition.name)}
              disabled={isDisabled}
              className={`w-full text-left ${
                isMobile
                  ? 'px-[18px] py-[11px] font-baloo-2 text-[15px] border-b border-white/[0.06] last:border-b-0'
                  : 'min-h-11 px-3 py-2 rounded-[10px] text-[16px] leading-snug focus-visible:-outline-offset-2'
              } ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-white/5'} ${
                index === selectedIndex && !isDisabled ? 'bg-white/10' : ''
              }`}
            >
              <div className={`font-medium ${isDisabled ? 'text-dim' : 'text-white/90'}`}>
                {condition.name}
                {isDisabled && (
                  <span className="ml-2 text-xs opacity-70">(Previously selected)</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Result count indicator */}
      {filteredConditions.length === 40 && (
        <div className="px-4 py-2 text-center text-xs text-muted border-t-2 border-line">
          Showing first 40 results. Type more to narrow down.
        </div>
      )}
    </Panel>
  );

  if (!isMobile) {
    return (
      <div ref={containerRef} className="relative">
        <div className="flex items-baseline justify-between gap-3 mb-1.5 text-[14px] leading-[1.2] font-semibold text-muted">
          <label htmlFor={inputProps.id}>{showLabel && `Guess ${current} / ${total}`}</label>
          {validationError && (
            <span id={errorId} role="alert" className="text-right text-[#ffb4a8]">
              {validationError}
            </span>
          )}
        </div>
        {dropdown}
        {isOpen && filteredConditions.length === 0 && !validationError && (
          <Panel floating className={`px-[18px] py-3 text-[15px] text-muted ${position}`}>
            No matching diagnosis
          </Panel>
        )}
        <div className="flex items-center gap-2 h-[60px] pl-5 pr-1.5 rounded-2xl bg-[#f3f6fc] outline-amber has-[input:focus-visible]:outline-3">
          <input
            ref={inputRef}
            {...inputProps}
            className="flex-1 min-w-0 h-full bg-transparent outline-none text-[18px] font-medium text-ground placeholder:text-slate-500"
          />
          <Button onClick={handleSubmit} disabled={disabled}>
            <span className="px-2 text-[18px] font-extrabold">Submit</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full max-w-2xl mx-auto relative z-50">
      {/* Positioning context: dropdown anchors to the pill only, not the error row */}
      <div className="relative">
        {dropdown}

        {/* Input pill: label · divider · input · Submit */}
        <div
          className={`flex items-center w-full rounded-2xl border gap-2.5 pl-3.5 pr-[7px] py-[7px] ${
            validationError ? 'border-[rgba(196,115,107,0.85)]' : 'border-[rgba(148,163,190,0.45)]'
          }`}
          style={PILL_STYLE}
        >
          {showLabel && (
            <>
              <p className="font-baloo-2 uppercase select-none flex-shrink-0 font-bold tracking-[0.1em] text-slate-500 text-[11px]">
                Guess {current} / {total}
              </p>
              <span className="flex-shrink-0 w-px h-[22px] bg-slate-400/40" aria-hidden="true" />
            </>
          )}

          <input
            ref={inputRef}
            {...inputProps}
            className="flex-1 min-w-0 bg-transparent outline-none font-baloo-2 font-medium text-slate-800 placeholder-slate-400 text-base"
          />

          <button
            onClick={handleSubmit}
            disabled={disabled}
            className={`flex items-center gap-2 font-baloo-2 font-bold flex-shrink-0 rounded-xl transition-transform active:scale-95 px-4 py-[9px] text-[15px] ${
              disabled ? 'bg-gray-500 text-gray-300 cursor-not-allowed' : 'text-black'
            }`}
            style={disabled ? undefined : ACCENT_STYLE}
          >
            Submit
            <Send size={16} />
          </button>
        </div>
      </div>

      {/* Validation error message */}
      {validationError && (
        <div
          id={errorId}
          role="alert"
          className="mt-2 px-3 py-2 rounded-lg text-[13px] font-baloo-2 flex items-center gap-2 text-[#ffd9d4] border border-[rgba(196,115,107,0.45)] bg-[rgba(196,115,107,0.18)]"
        >
          <svg
            className="w-4 h-4 flex-shrink-0"
            fill="currentColor"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
              clipRule="evenodd"
            />
          </svg>
          {validationError}
        </div>
      )}
    </div>
  );
}
