import React, { useEffect, useState } from 'react';
import { Box, Switch, Text } from 'folds';
import type { CinnyDesktop, DesktopPreferences } from '../../../../desktop';
import { SequenceCard } from '../../../components/sequence-card';
import { SettingTile } from '../../../components/setting-tile';
import { SequenceCardStyle } from '../styles.css';

const options = [
  {
    key: 'trayEnabled',
    title: 'Enable System Tray',
    description: 'Show the Cinny icon in the system tray or menu bar.',
  },
  {
    key: 'minimizeToTray',
    title: 'Minimize to Tray',
    description: 'Hide the window when you minimize Cinny.',
  },
  {
    key: 'closeToTray',
    title: 'Close to Tray',
    description: 'Keep Cinny running when you close the window. Use Quit Cinny to exit.',
  },
] as const;

export function Desktop({ desktop }: { desktop: CinnyDesktop }) {
  const [preferences, setPreferences] = useState<DesktopPreferences>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    desktop
      .getPreferences()
      .then(setPreferences, () => setError('Could not load desktop settings.'));
  }, [desktop]);

  const update = async (key: keyof DesktopPreferences, value: boolean) => {
    if (!preferences || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      setPreferences(await desktop.setPreferences({ ...preferences, [key]: value }));
    } catch {
      setError('Could not save desktop settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box direction="Column" gap="100">
      <Text size="L400">Desktop</Text>
      {options.map(({ key, title, description }) => (
        <SequenceCard
          key={key}
          className={SequenceCardStyle}
          variant="SurfaceVariant"
          direction="Column"
        >
          <SettingTile
            title={title}
            description={description}
            after={
              <Switch
                aria-label={title}
                variant="Primary"
                value={preferences?.[key] ?? false}
                disabled={
                  saving || !preferences || (key !== 'trayEnabled' && !preferences.trayEnabled)
                }
                onChange={(value) => update(key, value)}
              />
            }
          />
        </SequenceCard>
      ))}
      {error && (
        <Text role="alert" size="T200">
          {error}
        </Text>
      )}
    </Box>
  );
}
