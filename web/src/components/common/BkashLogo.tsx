import React from 'react'

interface BkashBirdMarkProps {
  size?: number
  tone?: 'brand' | 'white'
  className?: string
  style?: React.CSSProperties
}

export const BkashBirdMark: React.FC<BkashBirdMarkProps> = ({
  size = 24,
  tone = 'brand',
  className,
  style,
}) => {
  const radius = Math.max(4, Math.round(size * 0.24))

  return (
    <img
      src="/bkash-logo.png"
      alt="bKash"
      width={size}
      height={size}
      draggable={false}
      className={className}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${radius}px`,
        objectFit: 'cover',
        flexShrink: 0,
        display: 'inline-block',
        border: tone === 'white' ? '1.5px solid rgba(255, 255, 255, 0.55)' : '1px solid rgba(226, 19, 110, 0.16)',
        boxShadow:
          tone === 'white'
            ? '0 1px 4px rgba(0, 0, 0, 0.18)'
            : '0 2px 8px rgba(226, 19, 110, 0.22)',
        ...style,
      }}
    />
  )
}

interface BkashLogoProps {
  size?: 'sm' | 'md' | 'lg'
  language?: 'en' | 'bn'
  tone?: 'brand' | 'white'
  showWordmark?: boolean
  className?: string
  style?: React.CSSProperties
}

const SIZE_MAP = {
  sm: { icon: 22, fontSize: '0.94rem', gap: '7px' },
  md: { icon: 28, fontSize: '1.14rem', gap: '8px' },
  lg: { icon: 36, fontSize: '1.45rem', gap: '10px' },
} as const

export const BkashLogo: React.FC<BkashLogoProps> = ({
  size = 'md',
  language = 'en',
  tone = 'brand',
  showWordmark = true,
  className,
  style,
}) => {
  const dims = SIZE_MAP[size]
  const textColor = tone === 'white' ? '#FFFFFF' : '#E2136E'

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: dims.gap,
        lineHeight: 1,
        userSelect: 'none',
        ...style,
      }}
    >
      <BkashBirdMark size={dims.icon} tone={tone} />
      {showWordmark && (
        <span
          style={{
            color: textColor,
            fontWeight: 800,
            fontSize: dims.fontSize,
            letterSpacing: language === 'bn' ? '0' : '-0.025em',
            lineHeight: 1,
          }}
        >
          {language === 'bn' ? 'বিকাশ' : 'bKash'}
        </span>
      )}
    </span>
  )
}
