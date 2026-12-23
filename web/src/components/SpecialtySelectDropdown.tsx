import { useEffect, useMemo, useRef, useState } from 'react'
import type { SpecialtyItem } from '../types/models'

interface SpecialtySelectDropdownProps {
  id: string
  labelId: string
  options: SpecialtyItem[]
  value: string
  language: 'en' | 'bn'
  onChange: (value: string) => void
}

/**
 * Custom tall scrollable specialty dropdown with search and visible scrollbar
 * so all 20 canonical/Supabase specialties are clearly accessible without clipping.
 */
export default function SpecialtySelectDropdown({
  id,
  labelId,
  options,
  value,
  language,
  onChange,
}: SpecialtySelectDropdownProps) {
  const [open, setOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const selectedOption = options.find((s) => s.name === value) ?? options[0]
  const selectedLabel = selectedOption
    ? language === 'bn'
      ? selectedOption.nameBn
      : selectedOption.name
    : value

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (spec) =>
        spec.name.toLowerCase().includes(q) ||
        spec.nameBn.toLowerCase().includes(q)
    )
  }, [options, search])

  useEffect(() => {
    if (!open) return

    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect && typeof window !== 'undefined') {
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setOpenUpward(spaceBelow < 360 && spaceAbove > spaceBelow)
    }

    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 0)

    const handleMouseDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
        setSearch('')
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setSearch('')
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleToggle = () => {
    setOpen((prev) => {
      if (prev) setSearch('')
      return !prev
    })
  }

  const handleSelect = (name: string) => {
    onChange(name)
    setOpen(false)
    setSearch('')
    triggerRef.current?.focus()
  }

  return (
    <div ref={containerRef} className="specialty-dropdown">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`form-select specialty-dropdown-trigger${open ? ' is-open' : ''}`}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span className="specialty-dropdown-value">{selectedLabel}</span>
        <svg
          className={`specialty-dropdown-chevron${open ? ' is-open' : ''}`}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div
          className={`specialty-dropdown-menu${openUpward ? ' is-upward' : ''}`}
        >
          <div className="specialty-dropdown-header">
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                language === 'bn'
                  ? `বিশেষত্ব খুঁজুন (${options.length})...`
                  : `Search ${options.length} specialties...`
              }
              aria-label="Search medical specialties"
              className="specialty-dropdown-search"
            />
            <div className="specialty-dropdown-meta">
              <span>
                {language === 'bn'
                  ? `${filteredOptions.length} / ${options.length}টি বিশেষত্ব`
                  : `Showing ${filteredOptions.length} of ${options.length} specialties`}
              </span>
              <span>
                {language === 'bn' ? 'নিচে স্ক্রল করুন' : 'Scroll to view all'}
              </span>
            </div>
          </div>

          <div
            role="listbox"
            aria-labelledby={labelId}
            className="specialty-dropdown-list"
          >
            {filteredOptions.length === 0 ? (
              <div className="specialty-dropdown-empty">
                {language === 'bn'
                  ? 'কোনো বিশেষত্ব পাওয়া যায়নি'
                  : 'No matching specialty found'}
              </div>
            ) : (
              filteredOptions.map((spec) => {
                const label = language === 'bn' ? spec.nameBn : spec.name
                const isSelected = spec.name === value
                return (
                  <button
                    key={spec.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`specialty-dropdown-option${isSelected ? ' is-selected' : ''}`}
                    onClick={() => handleSelect(spec.name)}
                  >
                    <span>{label}</span>
                    {isSelected && (
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
