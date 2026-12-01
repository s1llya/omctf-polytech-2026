import { useState } from 'react';
import { Gauge, KeyRound, Puzzle, Server, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Modal } from '@/components/ui/feedback';
import { Tabs } from '@/components/ui/tabs';
import { AccountSection } from './account-section';
import { TokensSection } from './tokens-section';
import { McpSection } from './mcp-section';
import { SkillsSection } from './skills-section';
import { UsageSection } from './usage-section';

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('mcp');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Настройки"
      description="MCP-серверы, токены, скиллы, лимиты и аккаунт"
      panelClassName="h-[min(88dvh,46rem)] max-w-3xl"
      bodyClassName="flex flex-col"
    >
      <Tabs
        value={tab}
        onChange={setTab}
        className="flex min-h-0 flex-1 flex-col"
        panelClassName="scrollbar-slim min-h-0 flex-1 overflow-y-auto pl-px pr-1"
        items={[
          {
            id: 'mcp',
            label: 'MCP-серверы',
            icon: <Server className="h-4 w-4" aria-hidden="true" />,
            content: <McpSection />,
          },
          {
            id: 'tokens',
            label: 'API-токены',
            icon: <KeyRound className="h-4 w-4" aria-hidden="true" />,
            content: <TokensSection userId={user?.id} />,
          },
          {
            id: 'skills',
            label: 'Скиллы',
            icon: <Puzzle className="h-4 w-4" aria-hidden="true" />,
            content: <SkillsSection />,
          },
          {
            id: 'usage',
            label: 'Лимиты',
            icon: <Gauge className="h-4 w-4" aria-hidden="true" />,
            content: <UsageSection />,
          },
          {
            id: 'account',
            label: 'Аккаунт',
            icon: <UserRound className="h-4 w-4" aria-hidden="true" />,
            content: (
              <AccountSection
                onLogout={() => {
                  onClose();
                  logout();
                }}
              />
            ),
          },
        ]}
      />
    </Modal>
  );
}
