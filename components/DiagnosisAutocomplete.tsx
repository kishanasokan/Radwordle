'use client';

import { useState, useEffect, useId, useRef, useMemo, useCallback } from 'react';
import { useSound } from '@/hooks/useSound';
import { Condition } from '@/lib/supabase';
import Button from './ui/Button';
import Panel from './ui/Panel';

interface DiagnosisAutocompleteProps {
  conditions: Condition[];
  onSubmit: (diagnosis: string) => void;
  onDropdownStateChange: (isOpen: boolean) => void;
  previousGuesses?: string[];
  disabled?: boolean;
  /** When provided, shows the "Guess N / total" label above the bar. */
  current?: number;
  total?: number;
}

export default function DiagnosisAutocomplete({
  conditions,
  onSubmit,
  onDropdownStateChange,
  previousGuesses = [],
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

  // The list opens upward: above the "Guess N / 5" line, where errors show too. On phones it covers
  // that line, and all of it is at most 45% of what the keyboard leaves, so the picture stays in sight.
  const position =
    'absolute left-0 right-0 bottom-[60px] sm:bottom-full sm:mb-1.5 z-50 ' +
    'max-sm:max-h-[min(300px,var(--visible-height,var(--full-vh))*0.45)] max-sm:overflow-y-auto max-sm:overscroll-contain';
  const dropdown = isOpen && filteredConditions.length > 0 && (
    <Panel floating className={`overflow-hidden ${position}`}>
      <div ref={dropdownRef} className="overflow-y-auto sm:max-h-[280px] p-1.5">
        {filteredConditions.map((condition, index) => {
          const isDisabled = isPreviouslyGuessed(condition.name);

          return (
            <button
              key={condition.id}
              onClick={() => handleSelectOption(condition.name)}
              disabled={isDisabled}
              className={`w-full min-h-11 px-3 py-2 rounded-[10px] text-left text-[15px] sm:text-[16px] leading-snug focus-visible:-outline-offset-2 ${
                isDisabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-white/5'
              } ${index === selectedIndex && !isDisabled ? 'bg-white/10' : ''}`}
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

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-baseline justify-between gap-3 mb-1.5 text-[13px] leading-4 sm:text-[14px] sm:leading-[1.2] font-semibold text-muted">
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
      <div className="flex items-center gap-2 h-[54px] pl-4 pr-[3px] sm:h-[60px] sm:pl-5 sm:pr-1.5 rounded-2xl bg-[#f3f6fc] outline-amber has-[input:focus-visible]:outline-3">
        <input
          ref={inputRef}
          {...inputProps}
          className="flex-1 min-w-0 h-full bg-transparent outline-none text-[16px] sm:text-[18px] font-medium text-ground placeholder:text-slate-500"
        />
        <Button onClick={handleSubmit} disabled={disabled}>
          <span className="text-[16px] sm:px-2 sm:text-[18px] font-extrabold">Submit</span>
        </Button>
      </div>
    </div>
  );
}
