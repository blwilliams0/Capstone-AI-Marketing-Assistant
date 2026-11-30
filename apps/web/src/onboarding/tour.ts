import type { Capability, MeResponse } from '@the-pocket/shared';
import { onboardingStoragePrefix } from './storage';

export interface TourStep {
  id: string;
  route: string;
  title: string;
  text: string;
  needs?: Capability;
  target?: string;
}

export const steps: readonly TourStep[] = [
  { id: 'today', route: '/', title: 'See what’s happening today', text: 'At a Glance brings together your schedule, reminders, upcoming occasions and recent team activity.' },
  { id: 'composer', route: '/', title: 'Start with an idea', needs: 'assistant.use', text: 'Ask a quick marketing question or begin with a document or photo. Attachments require your permission before review. Sending opens the conversation in AI Advisor.' },
  { id: 'opportunities', route: '/', title: 'Plan for what’s ahead', needs: 'content.view', text: 'Upcoming occasions are ideas for planning. Open an occasion in Calendar to prepare a P.I.P.A. prompt you can edit and send when ready.' },
  { id: 'quick-capture', route: '/', title: 'Capture a moment', needs: 'content.draft', text: 'Quick Capture opens the camera and photo picker. Review or retake your photo before adding it to the library.' },
  { id: 'advisor', route: '/assistant', title: 'Talk with P.I.P.A.', needs: 'assistant.use', text: 'Continue a conversation about strategy, documents, or photographs. P.I.P.A. can use approved restaurant guidance. Check uncertain facts, current menu details and permissions before using a recommendation.' },
  { id: 'photo-intake', route: '/visual', title: 'Open a photo in Visual Studio', needs: 'content.draft', text: 'Take or upload a photograph, or find an original or edited copy in Media Library. Select any photo to open the editor with presets, Adjust and Crop. Ask P.I.P.A. for guidance or review, then save an edited copy for marketing.' },
  { id: 'feed', route: '/feed-planner', title: 'Build a visual story', needs: 'content.draft', text: 'Arrange and compare proposed layouts. Check neighboring photos for rhythm, subject variety and story. Planned photos and published content stay distinct.' },
  { id: 'content', route: '/posts', title: 'Take content from draft to review', needs: 'content.view', text: 'Content tracks drafts, revisions, photos and approval. Each approval applies to one exact version. An authorized person publishes approved content manually and records the outcome.' },
  { id: 'calendar', route: '/calendar', title: 'Plan around events and occasions', needs: 'content.view', text: 'See scheduled content, events, personal and assigned reminders, and holidays. Use an upcoming occasion to prepare a marketing conversation. Calendar entries alone do not confirm restaurant specials or hours.' },
  { id: 'performance', route: '/performance', title: 'Understand what you can measure', needs: 'analytics.view', text: 'Performance Insights separates recorded workflow activity from marketing measurements. Check which dates and results the report covers. A missing result can be different from zero.' },
  { id: 'knowledge', route: '/knowledge', title: 'Find The Pocket’s approved guidance', needs: 'knowledge.view', text: 'Brand Studio holds approved rules, facts and reference material. Review dates and verification guidance. Proposals enter the approved material only after management reviews them.' },
  { id: 'standards', route: '/visual#visual-standards', title: 'Use approved visual standards', needs: 'content.draft', text: 'Find photography references and approved presets in Visual Standards. Reference permissions determine what P.I.P.A. can use to support a review.' },
  { id: 'approvals', route: '/posts?filter=review', target: 'content', title: 'Review content decisions', needs: 'post.approve', text: 'Check the draft, photo and any open questions before making a decision. Any edit after approval creates a version that needs a new decision.' },
  { id: 'brand-approval', route: '/knowledge', target: 'knowledge', title: 'Review brand and reference proposals', needs: 'brand.approve', text: 'Management reviews and approves specific versions of brand knowledge and visual standards. Use the existing Brand Studio and Visual Standards controls to review evidence and permissions.' },
  { id: 'staff', route: '/staff', title: 'Manage employee access', needs: 'users.manage', text: 'Staff Management controls who can use the workspace and which actions each role can take. Review access when a team member’s responsibilities change.' },
  { id: 'costs', route: '/performance#ai-costs', title: 'Monitor AI spending', needs: 'analytics.view_sensitive', text: 'Review the monthly allowance, provider cost estimates and reservations. Check the provider invoice before reconciling an unsettled request.' },
  { id: 'reminders', route: '/reminders', title: 'Keep track of reminders', text: 'Reminders holds in-app notifications and your assigned reminders. Email delivery depends on your preferences, a verified account and the configured service.' },
  { id: 'settings', route: '/settings', title: 'Find your settings and installation help', text: 'Settings has your account, preferences, and steps to install the studio in supported phone and desktop browsers. You can also replay this tour here.' },
];

export const tourEvent = 'studio-onboarding';
export type Progress = { state: 'welcome' | 'done' | 'paused'; step?: string };

const key = (me: MeResponse) => `${onboardingStoragePrefix}${me.restaurantId}.${me.userId}`;
const storage = () => __MOCK_AUTH__ ? sessionStorage : localStorage;

export function readProgress(me: MeResponse): Progress {
  try {
    const raw: unknown = JSON.parse(storage().getItem(key(me)) ?? 'null');
    if (raw && typeof raw === 'object' && 'state' in raw) {
      if (raw.state === 'done') return { state: 'done' };
      if (raw.state === 'paused' && 'step' in raw && typeof raw.step === 'string') return { state: 'paused', step: raw.step };
    }
  } catch { /* The tour still works without browser storage. */ }
  return { state: 'welcome' };
}

export function saveProgress(me: MeResponse, progress: Progress) {
  try { storage().setItem(key(me), JSON.stringify(progress)); } catch { /* This visit keeps its in-memory progress. */ }
}
