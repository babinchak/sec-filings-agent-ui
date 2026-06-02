import { Flex, Heading, IconButton, Tooltip } from '@radix-ui/themes'
import { GearIcon, SunIcon, MoonIcon } from '@radix-ui/react-icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAppearance } from '../theme/appearance'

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
  return (
    <Flex align="center" justify="between" px="5" py="3">
      <Heading size="4">{titleFor(pathname)}</Heading>
      <Flex gap="2">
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
