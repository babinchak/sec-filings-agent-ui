import { useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Flex,
  Heading,
  Separator,
  Spinner,
  Text,
  TextField
} from '@radix-ui/themes'
import { CheckCircledIcon, CrossCircledIcon, InfoCircledIcon } from '@radix-ui/react-icons'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import { SECRET_KEYS, type SidecarState, type SidecarStatus } from '@shared/ipc'

function useKeyStatus(): UseQueryResult<Record<string, boolean>> {
  return useQuery({
    queryKey: ['app', 'keyStatus'],
    queryFn: () => window.api.app.getKeyStatus()
  })
}

function useEngineDir(): UseQueryResult<string> {
  return useQuery({
    queryKey: ['app', 'engineDir'],
    queryFn: () => window.api.app.getEngineDir()
  })
}

function useSetSecret(): UseMutationResult<void, Error, { key: string; value: string }> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { key: string; value: string }) => window.api.app.setSecret(v.key, v.value),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app', 'keyStatus'] })
  })
}

function useSetEngineDir(): UseMutationResult<void, Error, string> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (dir: string) => window.api.app.setEngineDir(dir),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app', 'engineDir'] })
  })
}

function useImportEnv(): UseMutationResult<{ imported: string[] }, Error, string | undefined> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (path?: string) => window.api.app.importEnv(path),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app', 'keyStatus'] })
  })
}

function usePythonPath(): UseQueryResult<string> {
  return useQuery({
    queryKey: ['app', 'pythonPath'],
    queryFn: () => window.api.app.getPythonPath()
  })
}

function useSetPythonPath(): UseMutationResult<void, Error, string> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (path: string) => window.api.app.setPythonPath(path),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['app', 'pythonPath'] })
  })
}

function useSidecarStatus(): UseQueryResult<SidecarStatus> {
  return useQuery({
    queryKey: ['sidecar', 'status'],
    queryFn: () => window.api.sidecar.status(),
    refetchInterval: (query) => (query.state.data?.state === 'starting' ? 1500 : false)
  })
}

function useStartSidecar(): UseMutationResult<SidecarStatus, Error, void> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => window.api.sidecar.start(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sidecar', 'status'] })
  })
}

function useStopSidecar(): UseMutationResult<SidecarStatus, Error, void> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => window.api.sidecar.stop(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sidecar', 'status'] })
  })
}

const SIDECAR_BADGE: Record<SidecarState, { color: 'gray' | 'amber' | 'green' | 'red'; label: string }> =
  {
    stopped: { color: 'gray', label: 'Stopped' },
    starting: { color: 'amber', label: 'Starting' },
    ready: { color: 'green', label: 'Ready' },
    error: { color: 'red', label: 'Error' }
  }

function SecretRow({ name, isSet }: { name: string; isSet: boolean }): React.JSX.Element {
  const [value, setValue] = useState('')
  const setSecret = useSetSecret()

  const save = (): void => {
    setSecret.mutate(
      { key: name, value },
      {
        onSuccess: () => setValue('')
      }
    )
  }

  return (
    <Flex align="center" gap="3" wrap="wrap">
      <Box style={{ width: 200 }}>
        <Text size="2" weight="medium">
          {name}
        </Text>
      </Box>
      <Box style={{ width: 92 }}>
        {isSet ? (
          <Badge color="green" variant="soft">
            <CheckCircledIcon /> set
          </Badge>
        ) : (
          <Badge color="gray" variant="soft">
            <CrossCircledIcon /> not set
          </Badge>
        )}
      </Box>
      <Box style={{ flex: 1, minWidth: 220 }}>
        <TextField.Root
          size="2"
          type="password"
          placeholder={isSet ? 'Enter a new value to replace' : 'Enter value'}
          value={value}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
        />
      </Box>
      <Button
        size="2"
        variant="soft"
        disabled={value.trim().length === 0}
        loading={setSecret.isPending}
        onClick={save}
      >
        Save
      </Button>
    </Flex>
  )
}

export default function Settings(): React.JSX.Element {
  const keyStatus = useKeyStatus()
  const engineDir = useEngineDir()
  const setEngineDir = useSetEngineDir()
  const importEnv = useImportEnv()
  const pythonPath = usePythonPath()
  const setPythonPath = useSetPythonPath()
  const sidecarStatus = useSidecarStatus()
  const startSidecar = useStartSidecar()
  const stopSidecar = useStopSidecar()

  // Seed the editable input from the loaded engine dir; re-sync if the loaded
  // value changes (adjusting state during render is the React-recommended
  // alternative to a setState-in-effect).
  const [dirInput, setDirInput] = useState('')
  const [loadedDir, setLoadedDir] = useState<string | undefined>(undefined)
  if (engineDir.data !== undefined && engineDir.data !== loadedDir) {
    setLoadedDir(engineDir.data)
    setDirInput(engineDir.data)
  }

  // Seed the python interpreter input from the loaded path (same render-time
  // sync pattern as the engine dir above).
  const [pythonInput, setPythonInput] = useState('')
  const [loadedPython, setLoadedPython] = useState<string | undefined>(undefined)
  if (pythonPath.data !== undefined && pythonPath.data !== loadedPython) {
    setLoadedPython(pythonPath.data)
    setPythonInput(pythonPath.data)
  }

  const sidecar = sidecarStatus.data
  const sidecarState: SidecarState = sidecar?.state ?? 'stopped'
  const badge = SIDECAR_BADGE[sidecarState]

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 860 }}>
      <Box>
        <Heading size="6">Settings</Heading>
        <Text color="gray" size="2">
          Secrets are stored encrypted in the app data folder and never leave the main process.
        </Text>
      </Box>

      <Card>
        <Flex direction="column" gap="3">
          <Heading size="3">API keys & identity</Heading>
          <Callout.Root color="blue" variant="soft">
            <Callout.Icon>
              <InfoCircledIcon />
            </Callout.Icon>
            <Callout.Text>
              Import every known key at once from the engine&apos;s .env file, or set values
              individually below.
            </Callout.Text>
          </Callout.Root>

          <Flex align="center" gap="3" wrap="wrap">
            <Button
              variant="solid"
              loading={importEnv.isPending}
              onClick={() => importEnv.mutate(undefined)}
            >
              Import from .env
            </Button>
            {importEnv.isSuccess && (
              <Text size="2" color="gray">
                {importEnv.data.imported.length > 0
                  ? `Imported: ${importEnv.data.imported.join(', ')}`
                  : 'No known keys found in .env'}
              </Text>
            )}
            {importEnv.isError && (
              <Text size="2" color="red">
                {(importEnv.error as Error).message}
              </Text>
            )}
          </Flex>

          <Separator size="4" />

          {keyStatus.isPending ? (
            <Flex align="center" gap="2">
              <Spinner /> <Text>Loading key status…</Text>
            </Flex>
          ) : keyStatus.isError ? (
            <Callout.Root color="red">
              <Callout.Icon>
                <CrossCircledIcon />
              </Callout.Icon>
              <Callout.Text>{(keyStatus.error as Error).message}</Callout.Text>
            </Callout.Root>
          ) : (
            <Flex direction="column" gap="3">
              {SECRET_KEYS.map((name) => (
                <SecretRow key={name} name={name} isSet={Boolean(keyStatus.data?.[name])} />
              ))}
            </Flex>
          )}
        </Flex>
      </Card>

      <Card>
        <Flex direction="column" gap="3">
          <Heading size="3">Engine directory</Heading>
          <Text color="gray" size="2">
            Path to the sibling sec_filings Python repo (used to locate the curated starter set and
            the .env import source).
          </Text>
          <Flex align="center" gap="3" wrap="wrap">
            <Box style={{ flex: 1, minWidth: 320 }}>
              <TextField.Root
                size="2"
                placeholder="C:/Users/conne/dev/sec-filings-agent"
                value={dirInput}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDirInput(e.target.value)}
              />
            </Box>
            <Button
              variant="soft"
              loading={setEngineDir.isPending}
              disabled={dirInput.trim().length === 0 || dirInput === engineDir.data}
              onClick={() => setEngineDir.mutate(dirInput.trim())}
            >
              Save
            </Button>
          </Flex>
        </Flex>
      </Card>

      <Card>
        <Flex direction="column" gap="3">
          <Heading size="3">Python sidecar</Heading>
          <Text color="gray" size="2">
            Defaults to sidecar/.venv/Scripts/python.exe. Provision it once with{' '}
            <code>uv sync</code> in the sidecar folder.
          </Text>
          <Flex align="center" gap="3" wrap="wrap">
            <Box style={{ flex: 1, minWidth: 320 }}>
              <TextField.Root
                size="2"
                placeholder="C:/Users/conne/dev/sec-filings-agent-ui/sidecar/.venv/Scripts/python.exe"
                value={pythonInput}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setPythonInput(e.target.value)
                }
              />
            </Box>
            <Button
              variant="soft"
              loading={setPythonPath.isPending}
              disabled={pythonInput.trim().length === 0 || pythonInput === pythonPath.data}
              onClick={() => setPythonPath.mutate(pythonInput.trim())}
            >
              Save
            </Button>
          </Flex>

          <Separator size="4" />

          <Flex align="center" gap="3" wrap="wrap">
            <Text size="2" weight="medium">
              Status
            </Text>
            <Badge color={badge.color} variant="soft">
              {sidecarState === 'starting' && <Spinner size="1" />}
              {badge.label}
            </Badge>
            {sidecar?.port != null && (
              <Text size="2" color="gray">
                port {sidecar.port}
              </Text>
            )}
            {sidecar?.edgartoolsVersion && (
              <Text size="2" color="gray">
                edgartools {sidecar.edgartoolsVersion}
              </Text>
            )}
            {sidecar?.edgarIdentity && (
              <Text size="2" color="gray">
                {sidecar.edgarIdentity}
              </Text>
            )}
          </Flex>

          {sidecarState === 'error' && sidecar?.error && (
            <Callout.Root color="red">
              <Callout.Icon>
                <CrossCircledIcon />
              </Callout.Icon>
              <Callout.Text>{sidecar.error}</Callout.Text>
            </Callout.Root>
          )}

          <Flex align="center" gap="3" wrap="wrap">
            <Button
              variant="solid"
              loading={startSidecar.isPending}
              disabled={sidecarState === 'ready' || sidecarState === 'starting'}
              onClick={() => startSidecar.mutate()}
            >
              Start
            </Button>
            <Button
              variant="soft"
              color="gray"
              loading={stopSidecar.isPending}
              disabled={sidecarState === 'stopped'}
              onClick={() => stopSidecar.mutate()}
            >
              Stop
            </Button>
          </Flex>
        </Flex>
      </Card>
    </Flex>
  )
}
