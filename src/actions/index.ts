// T043 — Action layer registry
// Source: development/tickets/done/T043-*
//
// getHandler(name) resolves to a NamedActionHandler. The route layer calls
// this to dispatch action invocations. Adding a new handler is two lines:
// import + registry entry.

import {
  memberCreate,
  memberBusinessJurisdictionSet,
  memberBusinessJurisdictionRemove,
  memberPlaceInterestAdd,
  memberPlaceInterestRemove,
  memberDefaultMetroSet,
  memberSignupProfileSet,
  memberZipSet,
  memberInterestsAdd,
  memberInterestsRemove,
  memberFollow,
  memberUnfollow,
  memberSavedSearchRemove,
  memberSavedSearchRestore,
  memberSearchSharingSet,
  memberNotificationsSet,
  memberPushSubscribe,
  memberPushUnsubscribe,
  memberNotificationsOpened,
  memberReminderSet,
  memberReminderRemove,
  memberReminderEveryForPage,
  memberHeartSet,
  memberSaveSet,
  memberPostCreate,
  memberPostWithdraw,
  memberPostAnswer,
} from './member'
import { searchDemandLog } from './search'
import { shelfLog } from './shelf'
import { mapLog } from './map'
import { usageLog } from './usage'
import { wonderJoin, wonderLeave, wonderOffer, wonderOfferWithdraw, wonderOfferDecide } from './wonder'
import {
  groupCreate,
  groupUpdateDraft,
  groupUpdate,
  groupActivate,
  groupMemberJoin,
  groupMemberLeave,
  groupFollow,
  groupUnfollow,
  groupPostCreate,
  groupPostEdit,
  groupPostDelete,
  groupArchive,
  groupDelete,
  groupDiscardDraft,
  groupRestore,
  groupUnclaimedRemove,
  groupUnclaimedRestore,
  groupMarketStallSet,
  groupMarketStallSkip,
  groupMarketStallRemove,
  groupMarketStallConfirm,
  groupClaimStart,
  groupClaimVerify,
  groupClaimProof,
  groupClaimDecide,
} from './group'
import { itemCreate, itemPublish, itemAttachLocation, featuredItemSave, featuredItemRemove } from './item'
import { tagReview } from './tag'
import { originRecord } from './origin'
import { problemReport } from './problem'
import { reportCreate, reportDecide, reportReverse, reportAnswer, reportPurgeTarget, reportPurge, reportNcmecRecord } from './report'
export { originRecord, originRecordInput, type OriginRecordInput } from './origin'
import { metroWaitlistJoin, metroWaitlistJoinAnonymous, metroWaitlistJourneyJoin, metroWaitlistPhoneJoin } from './metro'
import { townMakerAdd, townCreditSet } from './town'
import { builderContentSetVisible, builderContentDeleteAll } from './builder'
import type { NamedActionHandler } from './_lib/handler'

const REGISTRY: Record<string, NamedActionHandler<unknown, unknown>> = {
  'member.create': memberCreate as unknown as NamedActionHandler<unknown, unknown>,
  'group.create': groupCreate as unknown as NamedActionHandler<unknown, unknown>,
  'group.update_draft': groupUpdateDraft as unknown as NamedActionHandler<unknown, unknown>,
  // The owner edits a Page that is already live. Separate from update_draft
  // because a live Page's slug is frozen and the edit is an event.
  'group.update': groupUpdate as unknown as NamedActionHandler<unknown, unknown>,
  'group.activate': groupActivate as unknown as NamedActionHandler<unknown, unknown>,
  // #423 — owner-only: archive hides a Page from everyone else; delete hides
  // it at once and the purge removes it 14 days on; restore undoes either.
  'group.archive': groupArchive as unknown as NamedActionHandler<unknown, unknown>,
  'group.delete': groupDelete as unknown as NamedActionHandler<unknown, unknown>,
  'group.discard_draft': groupDiscardDraft as unknown as NamedActionHandler<unknown, unknown>,
  'group.restore': groupRestore as unknown as NamedActionHandler<unknown, unknown>,
  'item.create': itemCreate as unknown as NamedActionHandler<unknown, unknown>,
  'item.publish': itemPublish as unknown as NamedActionHandler<unknown, unknown>,
  'item.attach_location': itemAttachLocation as unknown as NamedActionHandler<unknown, unknown>,
  'item.featured_save': featuredItemSave as unknown as NamedActionHandler<unknown, unknown>,
  'item.featured_remove': featuredItemRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.business_jurisdiction.set': memberBusinessJurisdictionSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.business_jurisdiction.remove': memberBusinessJurisdictionRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.place_interest.add': memberPlaceInterestAdd as unknown as NamedActionHandler<unknown, unknown>,
  'member.place_interest.remove': memberPlaceInterestRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.default_metro.set': memberDefaultMetroSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.signup_profile.set': memberSignupProfileSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.zip.set': memberZipSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.interests.add': memberInterestsAdd as unknown as NamedActionHandler<unknown, unknown>,
  'member.interests.remove': memberInterestsRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.follow': memberFollow as unknown as NamedActionHandler<unknown, unknown>,
  'member.unfollow': memberUnfollow as unknown as NamedActionHandler<unknown, unknown>,
  // #904 — notifications
  'member.notifications.set': memberNotificationsSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.push.subscribe': memberPushSubscribe as unknown as NamedActionHandler<unknown, unknown>,
  'member.push.unsubscribe': memberPushUnsubscribe as unknown as NamedActionHandler<unknown, unknown>,
  'member.notifications.opened': memberNotificationsOpened as unknown as NamedActionHandler<unknown, unknown>,
  // #945 — Remind me
  'member.reminder.set': memberReminderSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.reminder.remove': memberReminderRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.reminder.every_for_page': memberReminderEveryForPage as unknown as NamedActionHandler<unknown, unknown>,
  'member.heart.set': memberHeartSet as unknown as NamedActionHandler<unknown, unknown>,
  'member.save.set': memberSaveSet as unknown as NamedActionHandler<unknown, unknown>,
  'member_post.create': memberPostCreate as unknown as NamedActionHandler<unknown, unknown>,
  'member_post.withdraw': memberPostWithdraw as unknown as NamedActionHandler<unknown, unknown>,
  'member_post.answer': memberPostAnswer as unknown as NamedActionHandler<unknown, unknown>,
  'group.market_stall.set': groupMarketStallSet as unknown as NamedActionHandler<unknown, unknown>,
  'group.market_stall.skip': groupMarketStallSkip as unknown as NamedActionHandler<unknown, unknown>,
  'group.market_stall.remove': groupMarketStallRemove as unknown as NamedActionHandler<unknown, unknown>,
  'group.market_stall.confirm': groupMarketStallConfirm as unknown as NamedActionHandler<unknown, unknown>,
  // T109 — F042 management-page write paths (venue unfollow/restore + group leave/join)
  'member.saved_search.remove': memberSavedSearchRemove as unknown as NamedActionHandler<unknown, unknown>,
  'member.saved_search.restore': memberSavedSearchRestore as unknown as NamedActionHandler<unknown, unknown>,
  // #909 — search demand: the switch on You, and a settled Explore search counted with no member id.
  'member.search_sharing.set': memberSearchSharingSet as unknown as NamedActionHandler<unknown, unknown>,
  'search.demand_log': searchDemandLog as unknown as NamedActionHandler<unknown, unknown>,
  // F121 — a shelf's weekly impressions, taps and saves, with no member id.
  'shelf.log': shelfLog as unknown as NamedActionHandler<unknown, unknown>,
  // plan #258 — Show on map and Directions taps per day, with no member id.
  'map.log': mapLog as unknown as NamedActionHandler<unknown, unknown>,
  // F133 — usage counts: a part of the app used, or a step reached, with no member id.
  'usage.log': usageLog as unknown as NamedActionHandler<unknown, unknown>,
  'group.member_leave': groupMemberLeave as unknown as NamedActionHandler<unknown, unknown>,
  'group.member_join': groupMemberJoin as unknown as NamedActionHandler<unknown, unknown>,
  // F067 — following a Page. Privacy decides follow vs join.
  'group.follow': groupFollow as unknown as NamedActionHandler<unknown, unknown>,
  'group.unfollow': groupUnfollow as unknown as NamedActionHandler<unknown, unknown>,
  // T164 — F072: a Page owner posts. There is no 'group.post_delete'.
  'group.post_create': groupPostCreate as unknown as NamedActionHandler<unknown, unknown>,
  'group.post_edit': groupPostEdit as unknown as NamedActionHandler<unknown, unknown>,
  // #318 — soft delete: hidden everywhere, kept for reports and audit.
  'group.post_delete': groupPostDelete as unknown as NamedActionHandler<unknown, unknown>,
  // T159 — F058: a member reports something; the photo hides at once.
  'report.create': reportCreate as unknown as NamedActionHandler<unknown, unknown>,
  // T122 (#12) — the operator's two outcomes. Operator-only, enforced in the
  // handlers; absence of a button is not authorization.
  // A decision is an event, not a state overwrite — `report.reverse` undoes any
  // past one by recording a new decision that points at it.
  'report.decide': reportDecide as unknown as NamedActionHandler<unknown, unknown>,
  'problem.report': problemReport as unknown as NamedActionHandler<unknown, unknown>,
  'report.reverse': reportReverse as unknown as NamedActionHandler<unknown, unknown>,
  // #287 — the operator marks a tag safe or unsafe after it has appeared.
  'tag.review': tagReview as unknown as NamedActionHandler<unknown, unknown>,
  // F102 — the poster's one answer to a hide.
  'report.answer': reportAnswer as unknown as NamedActionHandler<unknown, unknown>,
  'report.purge_target': reportPurgeTarget as unknown as NamedActionHandler<unknown, unknown>,
  'report.ncmec_record': reportNcmecRecord as unknown as NamedActionHandler<unknown, unknown>,
  'report.purge': reportPurge as unknown as NamedActionHandler<unknown, unknown>,
  // F102 criterion 13 — where a post or upload came from; operator-only, kept a year.
  'origin.record': originRecord as unknown as NamedActionHandler<unknown, unknown>,
  // T163 — F076: a person outside an open metro joins its waitlist.
  'metro.waitlist_join': metroWaitlistJoin as unknown as NamedActionHandler<unknown, unknown>,
  // T167 — F076 c13-15: the same step for someone with no account. Separate
  // handler because this one has no acting member to guard on at all.
  'metro.waitlist_join_anonymous': metroWaitlistJoinAnonymous as unknown as NamedActionHandler<unknown, unknown>,
  // #1299 — F076.3: the end of the one-question-per-screen waitlist journey. No account.
  'metro.waitlist_journey_join': metroWaitlistJourneyJoin as unknown as NamedActionHandler<unknown, unknown>,
  // #1662 — the chat window's sign-up outside an open market: a phone and a side, no account, no code.
  'metro.waitlist_phone_join': metroWaitlistPhoneJoin as unknown as NamedActionHandler<unknown, unknown>,
  // #388 — builder content, all at once. Operator-only, checked in the handlers.
  'builder.content_set_visible': builderContentSetVisible as unknown as NamedActionHandler<unknown, unknown>,
  'builder.content_delete_all': builderContentDeleteAll as unknown as NamedActionHandler<unknown, unknown>,
  // #353 — an unclaimed Page. Remove takes no account; a removal hides
  // the Page at once. Restore is operator-only, checked in the handler.
  'group.unclaimed_remove': groupUnclaimedRemove as unknown as NamedActionHandler<unknown, unknown>,
  'group.unclaimed_restore': groupUnclaimedRestore as unknown as NamedActionHandler<unknown, unknown>,
  // #987 — a signed-in claimant proves the business by a code; proof goes to an operator (decide is operator-only).
  'group.claim_start': groupClaimStart as unknown as NamedActionHandler<unknown, unknown>,
  'group.claim_verify': groupClaimVerify as unknown as NamedActionHandler<unknown, unknown>,
  'group.claim_proof': groupClaimProof as unknown as NamedActionHandler<unknown, unknown>,
  'group.claim_decide': groupClaimDecide as unknown as NamedActionHandler<unknown, unknown>,
  // F118 — open your town.
  'town.maker_add': townMakerAdd as unknown as NamedActionHandler<unknown, unknown>,
  'town.credit_set': townCreditSet as unknown as NamedActionHandler<unknown, unknown>,
  // F117 — Wonders: I'm in with a size, helping in a role; deciding is the Page's managers', checked in the handler.
  'wonder.join': wonderJoin as unknown as NamedActionHandler<unknown, unknown>,
  'wonder.leave': wonderLeave as unknown as NamedActionHandler<unknown, unknown>,
  'wonder.offer': wonderOffer as unknown as NamedActionHandler<unknown, unknown>,
  'wonder.offer_withdraw': wonderOfferWithdraw as unknown as NamedActionHandler<unknown, unknown>,
  'wonder.offer_decide': wonderOfferDecide as unknown as NamedActionHandler<unknown, unknown>,
}

export function getHandler(name: string): NamedActionHandler<unknown, unknown> | null {
  return REGISTRY[name] ?? null
}

export function listHandlers(): string[] {
  return Object.keys(REGISTRY).sort()
}

// Re-exports for convenience.
export {
  memberCreate,
  memberPlaceInterestAdd,
  memberDefaultMetroSet,
  memberSignupProfileSet,
  memberZipSet,
  memberInterestsAdd,
  memberInterestsRemove,
  memberFollow,
  memberUnfollow,
  memberBusinessJurisdictionSet,
  memberBusinessJurisdictionRemove,
  memberSavedSearchCreate,
  memberSavedSearchRemove,
  memberSavedSearchRestore,
  memberSearchSharingSet,
  memberNotificationsSet,
  memberPushSubscribe,
  memberPushUnsubscribe,
  memberNotificationsOpened,
  memberReminderSet,
  memberReminderRemove,
  memberReminderEveryForPage,
  memberHeartSet,
  memberSaveSet,
  memberPostCreate,
  memberPostWithdraw,
  memberPostAnswer,
  MEMBER_POST_REFUSED,
} from './member'
export type { MemberHeartSetInput, MemberPostCreateInput } from './member'
export { searchDemandLog } from './search'
export { shelfLog, SHELF_EVENTS } from './shelf'
export { mapLog, MAP_TAP_KINDS } from './map'
export { usageLog, USAGE_PARTS, FUNNEL_STEPS, type UsagePart, type FunnelStep } from './usage'
export { townMakerAdd, townCreditSet, DAILY_ADDS, type TownMakerAddResult } from './town'
export { wonderJoin, wonderLeave, wonderOffer, wonderOfferWithdraw, wonderOfferDecide, PICK_A_SIZE } from './wonder'
export { groupCreate, groupUpdateDraft, groupUpdate, groupActivate, groupMemberJoin, groupMemberLeave } from './group'
export { groupMarketStallSet, groupMarketStallSkip, groupMarketStallRemove, groupMarketStallConfirm } from './group'
export { groupArchive, groupDelete, groupDiscardDraft, groupRestore, DELETE_GRACE_DAYS, type GroupLifecycleResult } from './group'
export { groupFollow, groupUnfollow, relationshipFor, type Relationship } from './group'
export {
  groupPostCreate,
  groupPostEdit,
  groupPostDelete,
  groupPostCreateInput,
  groupPostEditInput,
  type GroupPostCreateInput,
  type GroupPostEditInput,
  type GroupPostCreateResult,
  type GroupPostEditResult,
} from './group'
export { itemCreate, itemPublish, itemAttachLocation, featuredItemSave, featuredItemRemove } from './item'
export {
  reportCreate,
  reportDecide,
  reportReverse,
  reportAnswer,
  reportPurgeTarget,
  reportPurge,
  reportNcmecRecord,
  reportCreateInput,
  type ReportCreateInput,
  type ReportCreateResult,
} from './report'
export { tagReview, tagReviewInput, type TagReviewInput } from './tag'
export {
  metroWaitlistJoin,
  metroWaitlistJoinInput,
  WAITLIST_ROLES,
  type WaitlistRole,
  type MetroWaitlistJoinInput,
  type MetroWaitlistJoinResult,
} from './metro'
export {
  metroWaitlistJoinAnonymous,
  metroWaitlistJoinAnonymousInput,
  type MetroWaitlistJoinAnonymousInput,
  type MetroWaitlistJoinAnonymousResult,
} from './metro'
export {
  metroWaitlistJourneyJoin,
  metroWaitlistJourneyJoinInput,
  metroWaitlistPhoneJoin,
  metroWaitlistPhoneJoinInput,
  type MetroWaitlistJourneyJoinInput,
  type MetroWaitlistJourneyJoinResult,
} from './metro'
export {
  ActionError,
  ValidationError,
  AuthorizationError,
  ConflictError,
  NotFoundError,
  TransientError,
  ACTION_ERROR_HTTP_STATUS,
  type ActionErrorCode,
} from './_lib/errors'
export { makeContext, type ActionContext, type ActingMemberId } from './_lib/context'
export { withTransaction, closePool } from './_lib/db'
export { problemReport } from './problem'
