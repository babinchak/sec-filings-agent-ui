import { Callout, Flex, Text } from '@radix-ui/themes'
import { ExclamationTriangleIcon } from '@radix-ui/react-icons'
import { CATALOG_GOTCHAS } from './catalog'
import './gotchas.css'

export function GotchasCallout(): React.JSX.Element {
  return (
    <Callout.Root color="amber" variant="surface">
      <Callout.Icon>
        <ExclamationTriangleIcon />
      </Callout.Icon>
      <Flex direction="column" gap="2">
        <Text weight="bold" size="2">
          Gotchas worth wiring into the agent
        </Text>
        <ul className="et-gotchas">
          {CATALOG_GOTCHAS.map((g) => (
            <li key={g}>
              <Text size="2" color="gray">
                {g}
              </Text>
            </li>
          ))}
        </ul>
      </Flex>
    </Callout.Root>
  )
}
