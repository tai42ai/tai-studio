/**
 * What the open dialog holds: the person's choices over the three reads they are made from, and
 * the body the open sends. A choice the person has not made follows its read: the agent the
 * address names, its active version, the version's own "keep running".
 */
import type { AgentListing, AgentTemplateVersion, ApiClient } from '@tai42/api-client';
import { agentsQuery, agentVersionsQuery, type RefreshableRead, useApi } from '@tai42/studio-sdk';
import { useState } from 'react';

import { agentVersionQuery } from './session-reads';
import { type OpeningRead, refreshableReads, useOpeningRead } from './use-opening-read';

type OpenBody = Parameters<ApiClient['openSession']>[0];

export interface OpenSessionForm {
  readonly agents: OpeningRead<AgentListing>;
  /** The chosen agent's name; `''` while none is chosen. */
  readonly agent: string;
  readonly chooseAgent: (name: string) => void;
  /** The chosen agent's versions, newest first. */
  readonly versions: OpeningRead<readonly AgentTemplateVersion[]>;
  /** The chosen version; `undefined` while the versions are not known. */
  readonly version: number | undefined;
  readonly chooseVersion: (version: number) => void;
  /** The read of the chosen version, which "keep running" starts from. */
  readonly versionRead: OpeningRead<AgentTemplateVersion>;
  /** The box's value; `undefined` while no value is known to apply. */
  readonly keepRunning: boolean | undefined;
  readonly setKeepRunning: (keepRunning: boolean) => void;
  readonly refreshReads: readonly RefreshableRead[];
  readonly body: OpenBody;
}

/** The wanted agent, where the listing holds it and it can be opened; else `''`. */
function offeredAgent(agents: OpeningRead<AgentListing>, wanted: string | undefined): string {
  if (agents.status !== 'landed') return '';
  return agents.data.items.find((item) => item.name === wanted && item.enabled)?.name ?? '';
}

function newestFirst(
  read: OpeningRead<AgentTemplateVersion[]>,
): OpeningRead<readonly AgentTemplateVersion[]> {
  if (read.status !== 'landed') return read;
  return { ...read, data: [...read.data].sort((a, b) => b.version - a.version) };
}

/** @param asked - The agent the address opens the dialog with. */
export function useOpenSessionForm(asked: string | undefined): OpenSessionForm {
  const api = useApi();
  const [pickedAgent, setPickedAgent] = useState<string | undefined>(undefined);
  const [pickedVersion, setPickedVersion] = useState<number | undefined>(undefined);
  const [touched, setTouched] = useState<boolean | undefined>(undefined);

  const agents = useOpeningRead(agentsQuery(api));
  const agent = offeredAgent(agents, pickedAgent ?? asked);

  const versions = newestFirst(
    useOpeningRead({ ...agentVersionsQuery(api, agent), enabled: agent !== '' }),
  );
  const active =
    versions.status === 'landed'
      ? versions.data.find((entry) => entry.is_current)?.version
      : undefined;
  const version = agent === '' ? undefined : (pickedVersion ?? active);

  const versionRead = useOpeningRead({
    ...agentVersionQuery(api, agent, version ?? 0),
    enabled: version !== undefined && touched === undefined,
  });
  const keepRunning =
    touched ?? (versionRead.status === 'landed' ? versionRead.data.body.keep_running : undefined);

  return {
    agents,
    agent,
    chooseAgent: (name) => {
      setPickedAgent(name);
      setPickedVersion(undefined);
    },
    versions,
    version,
    chooseVersion: setPickedVersion,
    versionRead,
    keepRunning,
    setKeepRunning: setTouched,
    refreshReads: refreshableReads(
      touched === undefined ? [agents, versions, versionRead] : [agents, versions],
    ),
    body: {
      agent,
      ...(version === undefined ? {} : { agent_version: version }),
      ...(touched === undefined ? {} : { keep_running: touched }),
    },
  };
}
