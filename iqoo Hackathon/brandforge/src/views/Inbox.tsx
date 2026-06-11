import React, { useState } from 'react';
import { useAppStore } from '../state/store';
import { InboxComment, setValue } from '../lib/db';

export default function Inbox() {
  const {
    commentsList,
    triageCommentOnDevice,
    executeOnDeviceReply,
    executePRDeescalationCloud,
    openRouterKey,
  } = useAppStore();

  const [filter, setFilter] = useState<'all' | 'pr_risk' | 'lead' | 'praise' | 'spam'>('all');
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [newComment, setNewComment] = useState('');
  const [adding, setAdding] = useState(false);

  const handleAddComment = async () => {
    const text = newComment.trim();
    if (!text) return;
    setAdding(true);
    const comment: InboxComment = {
      id: Math.random().toString(36).substring(7),
      author: 'Live Demo User',
      avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=100&h=100&q=80',
      text,
      platform: 'instagram',
      intent: 'praise', // default, will be re-classified by Gemma on reply
      sentiment: 'neu',
      priority: 1,
      suggestedReply: '',
      status: 'unread',
      timestamp: Date.now(),
    };
    await setValue('comments', comment);
    useAppStore.setState((s) => ({ commentsList: [comment, ...s.commentsList] }));
    setNewComment('');
    setAdding(false);
  };

  const filteredComments = filter === 'all'
    ? commentsList
    : commentsList.filter((c) => c.intent === filter);

  const pendingReviewCount = commentsList.filter((c) => c.intent === 'pr_risk' && c.status !== 'replied').length;
  const repliedCount = commentsList.filter((c) => c.status === 'replied').length;

  const intentColors: Record<string, string> = {
    praise: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    lead: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    spam: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
    complaint: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    pr_risk: 'bg-red-500/15 text-red-400 border-red-500/30',
  };

  const sentimentIcon: Record<string, string> = {
    pos: '😊',
    neu: '😐',
    neg: '😠',
  };

  const platformIcon: Record<string, string> = {
    instagram: '📸',
    twitter: '🐦',
    linkedin: '💼',
  };

  // Handler for the "Gemma Reply" button on each comment card
  const handleGemmaReply = async (comment: InboxComment) => {
    setReplyingId(comment.id);
    try {
      // First triage (classify) the comment on-device
      await triageCommentOnDevice(comment.id);
      // Then send the reply
      await executeOnDeviceReply(comment.id);
    } catch (err) {
      console.error('Gemma reply failed:', err);
    } finally {
      setReplyingId(null);
    }
  };

  // Handler for PR risk escalation
  const handleEscalate = async (comment: InboxComment) => {
    setReplyingId(comment.id);
    try {
      await triageCommentOnDevice(comment.id);
      await executePRDeescalationCloud(comment.id);
    } catch (err) {
      console.error('PR de-escalation failed:', err);
    } finally {
      setReplyingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 font-body-md bg-background text-on-background">

      {/* ── HEADER ── */}
      <section className="glass-panel rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary text-[22px]">forum</span>
            <h2 className="text-[17px] font-black text-on-surface tracking-tight">Community Inbox</h2>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider bg-primary/15 text-primary">
            {commentsList.length} comments
          </span>
        </div>
        <p className="text-[11px] text-on-surface-variant leading-relaxed">
          Click <strong className="text-primary">"Gemma Reply"</strong> on any comment to have on-device Gemma classify & generate a reply. 
          <strong className="text-red-400"> PR risks</strong> need your manual approval before sending.
        </p>
      </section>

      {/* ── ADD COMMENT ── */}
      <section className="glass-panel rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-2">
          <span className="material-symbols-outlined text-primary text-[16px]">add_comment</span>
          <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wide">Simulate a new comment</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAddComment()}
            placeholder="Type a comment to test Gemma reply..."
            className="flex-1 px-4 py-2.5 text-[12px] bg-surface-container border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary rounded-xl text-on-surface placeholder:text-on-surface-variant/50"
          />
          <button
            onClick={handleAddComment}
            disabled={adding || !newComment.trim()}
            className="px-4 py-2.5 bg-primary text-on-primary font-label-mono text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {adding ? 'Adding...' : 'Add Comment'}
          </button>
        </div>
      </section>

      {/* ── STATS ROW ── */}
      <section className="grid grid-cols-3 gap-3">
        <div className="glass-panel rounded-xl p-4 text-center">
          <p className="text-2xl font-black text-emerald-400">{repliedCount}</p>
          <p className="text-[9px] font-bold uppercase tracking-wider text-on-surface-variant mt-1">Replied</p>
        </div>
        <div className="glass-panel rounded-xl p-4 text-center">
          <p className="text-2xl font-black text-red-400">{pendingReviewCount}</p>
          <p className="text-[9px] font-bold uppercase tracking-wider text-on-surface-variant mt-1">PR Risk</p>
        </div>
        <div className="glass-panel rounded-xl p-4 text-center">
          <p className="text-2xl font-black text-on-surface">{commentsList.length - repliedCount}</p>
          <p className="text-[9px] font-bold uppercase tracking-wider text-on-surface-variant mt-1">Unreplied</p>
        </div>
      </section>

      {/* ── FILTER CHIPS ── */}
      <section className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
        {(['all', 'pr_risk', 'lead', 'praise', 'spam'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-wide whitespace-nowrap transition-all cursor-pointer border ${
              filter === f
                ? 'bg-primary text-on-primary border-transparent shadow-lg shadow-primary/20'
                : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:bg-surface-variant'
            }`}
          >
            {f === 'all' ? `All (${commentsList.length})` : 
             f === 'pr_risk' ? `⚠️ PR Risk (${commentsList.filter(c => c.intent === 'pr_risk').length})` :
             f === 'lead' ? `🎯 Leads (${commentsList.filter(c => c.intent === 'lead').length})` :
             f === 'praise' ? `❤️ Praise (${commentsList.filter(c => c.intent === 'praise').length})` :
             `🤖 Spam (${commentsList.filter(c => c.intent === 'spam').length})`}
          </button>
        ))}
      </section>

      {/* ── PR RISK BANNER ── */}
      {pendingReviewCount > 0 && (
        <section className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-red-400 text-[24px] mt-0.5">warning</span>
          <div>
            <p className="text-sm font-bold text-red-400">
              {pendingReviewCount} PR risk comment{pendingReviewCount > 1 ? 's' : ''} flagged
            </p>
            <p className="text-[11px] text-red-300/70 mt-1">
              These are potentially damaging. Use <strong>"De-escalate (Cloud)"</strong> or <strong>"Approve & Send"</strong> after reviewing the suggested reply.
            </p>
          </div>
        </section>
      )}

      {/* ── COMMENT CARDS ── */}
      <section className="flex flex-col gap-4">
        {filteredComments.map((comment) => (
          <CommentCard
            key={comment.id}
            comment={comment}
            intentColors={intentColors}
            sentimentIcon={sentimentIcon}
            platformIcon={platformIcon}
            isReplying={replyingId === comment.id}
            onGemmaReply={() => handleGemmaReply(comment)}
            onEscalate={() => handleEscalate(comment)}
            onApproveAndSend={() => executeOnDeviceReply(comment.id)}
            hasOpenRouterKey={!!openRouterKey}
          />
        ))}

        {filteredComments.length === 0 && (
          <div className="p-10 text-center text-on-surface-variant text-sm italic rounded-2xl border border-dashed border-outline-variant/30">
            No comments match this filter.
          </div>
        )}
      </section>

      {/* ── FOOTER ── */}
      <section className="mt-2 mb-8">
        <div className="font-label-mono text-label-mono bg-surface-container rounded-full px-5 py-2.5 border border-outline-variant/40 flex items-center justify-center gap-2 text-on-surface-variant text-[10px]">
          <span className="material-symbols-outlined text-[14px] text-primary">smart_toy</span>
          <span>
            Powered by <strong className="text-on-surface">On-device Gemma</strong> · 
            PR Risk: <strong className="text-red-400">Manual review required</strong>
          </span>
        </div>
      </section>
    </div>
  );
}

/* ── Individual Comment Card ── */
interface CommentCardProps {
  comment: InboxComment;
  intentColors: Record<string, string>;
  sentimentIcon: Record<string, string>;
  platformIcon: Record<string, string>;
  isReplying: boolean;
  onGemmaReply: () => void;
  onEscalate: () => void;
  onApproveAndSend: () => void;
  hasOpenRouterKey: boolean;
}

function CommentCard({ comment, intentColors, sentimentIcon, platformIcon, isReplying, onGemmaReply, onEscalate, onApproveAndSend, hasOpenRouterKey }: CommentCardProps) {
  const isPRRisk = comment.intent === 'pr_risk';
  const isReplied = comment.status === 'replied';

  return (
    <div className={`glass-panel rounded-2xl overflow-hidden border transition-all ${
      isPRRisk && !isReplied 
        ? 'border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.08)]' 
        : isReplied 
          ? 'border-emerald-500/20' 
          : 'border-outline-variant/30'
    }`}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-5 py-3 bg-surface-container/50 border-b border-outline-variant/20">
        <div className="flex items-center gap-2.5">
          <img src={comment.avatar} alt={comment.author} className="w-8 h-8 rounded-full border border-outline-variant/30 object-cover" />
          <div>
            <p className="text-[12px] font-bold text-on-surface">{comment.author}</p>
            <p className="text-[9px] text-on-surface-variant font-mono">
              {platformIcon[comment.platform] || '💬'} {comment.platform} · {new Date(comment.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isReplied ? (
            <span className="px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400">
              ✓ Replied
            </span>
          ) : isPRRisk ? (
            <span className="px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-red-500/15 text-red-400">
              ⚠ PR Risk
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-zinc-500/15 text-zinc-400">
              Unreplied
            </span>
          )}
        </div>
      </div>

      {/* Comment body */}
      <div className="px-5 py-4">
        <p className="text-[13px] text-on-surface leading-relaxed">"{comment.text}"</p>

        {/* Tags row */}
        <div className="flex flex-wrap gap-1.5 mt-3">
          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${intentColors[comment.intent] || 'bg-zinc-500/10 text-zinc-400'}`}>
            {comment.intent === 'pr_risk' ? '🚨 PR RISK' : comment.intent.toUpperCase()}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-surface-container border border-outline-variant/30 text-on-surface-variant">
            {sentimentIcon[comment.sentiment]} {comment.sentiment.toUpperCase()}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-surface-container border border-outline-variant/30 text-orange-400">
            Priority: {comment.priority}/5
          </span>
        </div>
      </div>

      {/* Reply section */}
      <div className="px-5 pb-4">
        {/* Show suggested reply only if replied */}
        {isReplied && (
          <div className={`rounded-xl p-3.5 mb-3 ${
            isPRRisk ? 'bg-red-500/5 border border-red-500/20' : 'bg-emerald-500/5 border border-emerald-500/20'
          }`}>
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="material-symbols-outlined text-[14px] text-on-surface-variant">
                {isPRRisk ? 'shield' : 'smart_toy'}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-on-surface-variant">
                {isPRRisk ? 'De-escalation reply (reviewed)' : 'Gemma auto-reply sent'}
              </span>
            </div>
            <p className="text-[12px] text-on-surface leading-relaxed italic">
              "{comment.suggestedReply}"
            </p>
          </div>
        )}

        {/* Action buttons */}
        {!isReplied && (
          <div className="flex flex-wrap gap-2">
            {/* Main Gemma Reply button - for non-PR-risk comments */}
            {!isPRRisk && (
              <button
                onClick={onGemmaReply}
                disabled={isReplying}
                className="flex items-center gap-1.5 px-5 py-2.5 bg-primary text-on-primary hover:bg-opacity-90 transition-all font-label-mono text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {isReplying ? (
                  <>
                    <span className="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
                    <span>Gemma thinking...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[15px]">smart_toy</span>
                    <span>Gemma Reply</span>
                  </>
                )}
              </button>
            )}

            {/* PR Risk: two options */}
            {isPRRisk && (
              <>
                <button
                  onClick={onEscalate}
                  disabled={isReplying || !hasOpenRouterKey}
                  className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 transition-all font-label-mono text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {isReplying ? (
                    <>
                      <span className="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
                      <span>De-escalating...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[15px]">cloud</span>
                      <span>De-escalate (Cloud AI)</span>
                    </>
                  )}
                </button>
                <button
                  onClick={onApproveAndSend}
                  disabled={isReplying}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-surface-container border border-outline-variant/30 text-on-surface-variant hover:bg-surface-variant transition-all font-label-mono text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]">check</span>
                  <span>Approve & Send</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Replied confirmations */}
        {isReplied && !isPRRisk && (
          <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold">
            <span className="material-symbols-outlined text-[14px]">check_circle</span>
            <span>Replied by Gemma on-device</span>
          </div>
        )}

        {isReplied && isPRRisk && (
          <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold">
            <span className="material-symbols-outlined text-[14px]">verified</span>
            <span>De-escalation reply sent after review</span>
          </div>
        )}
      </div>
    </div>
  );
}
