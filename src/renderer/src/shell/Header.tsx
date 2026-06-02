import { Badge, Flex, Heading, IconButton, Tooltip } from '@radix-ui/themes'
import { GearIcon, SunIcon, MoonIcon } from '@radix-ui/react-icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { SidecarState } from '@shared/ipc'
import { useAppearance } from '../theme/appearance'

const SIDECAR_INDICATOR: Record<
  SidecarState,
  { color: 'gray' | 'amber' | 'green' | 'red'; label: string }
> = {
  stopped: { color: 'gray', label: 'Sidecar stopped' },
  starting: { color: 'amber', label: 'Sidecar starting…' },
  ready: { color: 'green', label: 'Sidecar ready' },
  error: { color: 'red', label: 'Sidecar error' }
}

const TITLES: Record<string, string> = {
  '/financebench': 'FinanceBench',
  '/edgar-tools': 'EDGAR Tools',
  '/filings': 'SEC Filings',
  '/settings': 'Settings'
}

function titleFor(pathname: string): string {
  const match = Object.keys(TITLES).find((p) => pathname.startsWith(p))
  return match ? TITLES[match] : 'SEC Filings Agent'
}

export function Header(): React.JSX.Element {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { appearance, toggle } = useAppearance()
  const sidecar = useQuery({
    queryKey: ['sidecar', 'status'],
    queryFn: () => window.api.sidecar.status(),
    refetchInterval: 2000
  })
  const indicator = SIDECAR_INDICATOR[sidecar.data?.state ?? 'stopped']
  return (
    <Flex align="center" justify="between" px="5" py="3">
      <Heading size="4">{titleFor(pathname)}</Heading>
      <Flex align="center" gap="2">
        <Tooltip content={indicator.label}>
          <Badge
            color={indicator.color}
            variant="soft"
            radius="full"
            onClick={() => navigate('/settings')}
            role="button"
            aria-label={indicator.label}
            style={{ cursor: 'pointer' }}
          >
            <span
              style={{
                display: 'inline-block',
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: 'currentColor'
              }}
            />
            Sidecar
          </Badge>
        </Tooltip>
        <Tooltip content={appearance === 'dark' ? 'Switch to light' : 'Switch to dark'}>
          <IconButton variant="ghost" color="gray" onClick={toggle} aria-label="Toggle appearance">
            {appearance === 'dark' ? <SunIcon /> : <MoonIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip content="Settings">
          <IconButton
            variant="ghost"
            color="gray"
            onClick={() => navigate('/settings')}
            aria-label="Settings"
          >
            <GearIcon />
          </IconButton>
        </Tooltip>
      </Flex>
    </Flex>
  )
}
