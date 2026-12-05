/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { useMemo, useState } from 'react';
import { MessageEventWithoutRoomId, UnreadNotificationCounts } from 'neurone/lib/api/types';
import { Box, Chip, Icon, Icons, Text } from 'folds';
import { HTMLReactParserOptions } from 'html-react-parser';
import { Opts as LinkifyOpts } from 'linkifyjs';
import { useNavigate } from 'react-router-dom';
import { Timeline } from '../../../client/room';
import { useObservableValue } from '../../hooks/useObservableValue';
import { NavButton, NavItem } from '../../components/nav';
import { UnreadBadge, UnreadBadgeCenter } from '../../components/unread-badge';
import { ThreadTimeline } from '../../../client/room/ThreadTimeline';
import * as css from './styles.css';
import { MessageContent } from '../../components/MessageContent';
import { useClient } from '../../hooks/useClient';
import { NavItemContent } from '../../components/nav/styles.css';
import { RenderInlineContent } from '../../components/RenderInlineContent';
import { rContent, rUnsigned } from '../../../client/reader';
import { getLatestEditEvent } from '../../utils/room';
import { RedactedContent } from '../../components/message';
import {
  factoryRenderLinkifyWithMention,
  getReactCustomHtmlInlineParser,
  LINKIFY_OPTS,
  renderMatrixMention,
} from '../../plugins/react-custom-html-parser';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { getMxIdLocalPart } from '../../utils/matrix';
import { useGetRoomName } from '../../hooks/storage/useGetRoomName';
import { useRoomHeroes } from '../../hooks/storage/useRoomHeros';

type ThreadNavItemProps = {
  thread: ThreadTimeline;
  notification?: UnreadNotificationCounts;
  redactedEvents?: Set<string>;
  editEvents?: MessageEventWithoutRoomId[];
  htmlReactParserOptions: HTMLReactParserOptions;
  linkifyOpts: LinkifyOpts;
  onClick: () => void;
};
function ThreadNavItem({
  thread,
  notification,
  redactedEvents,
  editEvents,
  htmlReactParserOptions,
  linkifyOpts,
  onClick,
}: ThreadNavItemProps) {
  const ct = useClient();
  const { roomId } = thread;
  const meta = useObservableValue(thread.meta);
  const { rootEvent } = meta ?? {};

  const renderRoot = (event: MessageEventWithoutRoomId) => {
    const editedEvent = getLatestEditEvent(event, editEvents, redactedEvents);

    const redacted =
      redactedEvents?.has(event.event_id) || !!rUnsigned.redactedBecause(event.unsigned);

    if (redacted) {
      return <RedactedContent size="T300" truncate />;
    }

    return (
      <MessageContent
        event={event}
        editedEvent={undefined}
        roomId={roomId}
        decryptionManager={ct.decryption}
        size="T300"
        truncate
      >
        {(contentEvent) => (
          <RenderInlineContent
            size="T300"
            displayName={event.sender}
            eventType={contentEvent.type}
            edited={!!editedEvent}
            content={rContent.newContent(contentEvent.content) ?? contentEvent.content}
            htmlReactParserOptions={htmlReactParserOptions}
            linkifyOpts={linkifyOpts}
          />
        )}
      </MessageContent>
    );
  };

  return (
    <NavItem className={css.ThreadNavItem} variant="Background" radii="400">
      <NavButton onClick={onClick}>
        <Box className={NavItemContent} as="span" grow="Yes" alignItems="Center" gap="200">
          <Box as="span" grow="Yes" gap="100" alignItems="Center">
            {rootEvent ? (
              <>{renderRoot(rootEvent)}</>
            ) : (
              <Text as="span" size="T300" truncate>
                loading...
              </Text>
            )}
          </Box>
          {notification && (
            <UnreadBadgeCenter>
              <UnreadBadge
                highlight={(notification.highlight_count ?? 0) > 0}
                count={notification.notification_count ?? 0}
              />
            </UnreadBadgeCenter>
          )}
        </Box>
      </NavButton>
    </NavItem>
  );
}

type ThreadNavItemsProps = {
  linkPath: string;
  timeline: Timeline;
  roomSelected: boolean;
  threadNotifications: Map<string, UnreadNotificationCounts>;
};
export function ThreadNavItems({
  linkPath,
  timeline,
  roomSelected,
  threadNotifications,
}: ThreadNavItemsProps) {
  const ct = useClient();
  const useAuthentication = useMediaAuthentication();
  const navigate = useNavigate();
  const [viewMore, setViewMore] = useState(false);

  const threads = useObservableValue(timeline.threads);
  const edits = useObservableValue(timeline.relations.edits.eventToRelations);
  const redactedSet = useObservableValue(timeline.relations.redacted);

  const activeThread = useObservableValue(timeline.activeThread);
  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);

  const linkifyOpts = useMemo<LinkifyOpts>(() => {
    const renderMention = (href: string) =>
      renderMatrixMention(
        ct,
        timeline.roomId,
        href,
        {},
        (userId) => getMxIdLocalPart(userId) ?? userId,
        (roomId) => getRoomName(roomId),
        true
      );

    return {
      ...LINKIFY_OPTS,
      render: factoryRenderLinkifyWithMention(renderMention, true),
    };
  }, [ct, timeline, getRoomName]);

  const htmlReactParserInlineOptions = useMemo<HTMLReactParserOptions>(
    () =>
      getReactCustomHtmlInlineParser(ct, timeline.roomId, {
        linkifyOpts,
        useAuthentication,
        getMemberName: (userId) => getMxIdLocalPart(userId) ?? userId,
        getRoomName: (roomId) => getRoomName(roomId),
        noLink: true,
      }),
    [ct, timeline, linkifyOpts, useAuthentication, getRoomName]
  );

  const threadIds = Array.from(threadNotifications.keys());
  const slicedThreadIds = viewMore ? threadIds : threadIds.slice(0, 5);

  const handleOpenThread = (threadId: string) => {
    if (activeThread?.rootId !== threadId) {
      timeline.openThread(threadId);
    }
    if (!roomSelected) {
      navigate(linkPath);
    }
  };

  return (
    <>
      <Box className={css.ThreadNavItems} direction="Column">
        {slicedThreadIds.slice().map((threadId) => {
          const notification = threadNotifications.get(threadId);
          if (!notification) return null;
          const thread = threads.get(threadId) ?? timeline.registerThread(threadId);

          return (
            <ThreadNavItem
              key={threadId}
              thread={thread}
              notification={notification}
              editEvents={edits.get(threadId)}
              redactedEvents={redactedSet}
              htmlReactParserOptions={htmlReactParserInlineOptions}
              linkifyOpts={linkifyOpts}
              onClick={() => handleOpenThread(threadId)}
            />
          );
        })}
      </Box>
      {threadIds.length > 5 && (
        <Chip
          className={css.ThreadViewMoreChip}
          variant="Background"
          fill="None"
          radii="Pill"
          before={<Icon src={viewMore ? Icons.ChevronTop : Icons.ChevronBottom} size="50" />}
          onClick={() => setViewMore(!viewMore)}
        >
          <Text as="span" size="T200">
            {viewMore ? 'View Less' : `View ${threadIds.length - slicedThreadIds.length} More`}
          </Text>
        </Chip>
      )}
    </>
  );
}
