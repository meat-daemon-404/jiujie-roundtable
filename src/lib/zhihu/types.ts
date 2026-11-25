/**
 * Zhihu Open Platform HTTP API contracts.
 * Mirrors `.agents/skills/zhihu/references/http-api.md` (verified 2026-07-16 / S3 skill v0.7.5).
 */

export interface ZhihuApiResponse<T> {
  Code: number;
  Message: string;
  Data: T;
}

export interface ZhihuCommentInfo {
  Content: string;
}

export interface ZhihuSearchItem {
  Title: string;
  ContentType: string;
  ContentID: string;
  ContentText: string;
  Url: string;
  CommentCount: number;
  VoteUpCount: number;
  AuthorName: string;
  AuthorAvatar: string;
  AuthorBadge: string;
  AuthorBadgeText: string;
  EditTime: number;
  CommentInfoList?: ZhihuCommentInfo[];
  AuthorityLevel: string;
  RankingScore?: number;
}

export interface ZhihuSearchData {
  HasMore: boolean;
  SearchHashId?: string;
  Items: ZhihuSearchItem[];
  EmptyReason?: string;
}

export interface HotListItem {
  Title: string;
  Url: string;
  ThumbnailUrl: string;
  Summary: string;
}

export interface HotListData {
  Total: number;
  Items: HotListItem[];
}

export interface QuestionRecommendationItem {
  Title: string;
  Url: string;
}

export interface QuestionRecommendationData {
  Items: QuestionRecommendationItem[];
}

export interface QuestionAnswerSummaryItem {
  ContentType: string;
  ContentToken: string;
  Url: string;
  Summary: string;
}

export interface QuestionAnswersPaging {
  IsEnd: boolean;
  NextOffset?: number;
  Totals?: number;
}

export interface QuestionAnswersData {
  Items: QuestionAnswerSummaryItem[];
  Paging: QuestionAnswersPaging;
}

export type QuotaApiId =
  | "global_search"
  | "zhihu_search"
  | "hot_list"
  | "question_discovery"
  | "zhida_openai"
  | "tools"
  | "knowledge"
  | "user_data"
  | "creator";

export interface QuotaItem {
  APIID: QuotaApiId | string;
  APIName: string;
  TotalQuota: number;
  TotalUsed: number;
  RemainingQuota: number;
}

export type ZhidaModel = "zhida-fast-1p5" | "zhida-thinking-1p5" | "zhida-agent";

export interface ZhidaMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ZhidaChatResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      reasoning_content?: string;
      content: string;
    };
    finish_reason: string;
  }>;
}
