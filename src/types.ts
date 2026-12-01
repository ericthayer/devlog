
export type AppView = 'timeline' | 'upload' | 'editor' | 'settings' | 'article' | 'login';

export type UserRole = 'super_admin' | 'publisher' | 'reader';

export interface User {
  id: string;
  email: string;
  role: UserRole;
}

export interface Asset {
  id: string;
  originalName: string;
  aiName: string;
  type: string;
  topic: string;
  context: string;
  variant: string;
  version: string;
  fileType: string;
  url: string;
  size: number;
}

export type PostStatus = 'draft' | 'published' | 'archived';

export interface CaseStudy {
  id: string;
  title: string;
  status: PostStatus;
  date: string;
  /** Public URL segment. Set by the database; locked after first publish. Absent on unsaved/local posts. */
  slug?: string;
  /** ISO timestamp of the first publish. Never changes after it is set. */
  publishedAt?: string | null;
  /** ISO timestamp of the last database write. */
  updatedAt?: string;
  tags: string[];
  problem: string;
  approach: string;
  artifacts: Asset[];
  outcome: string;
  nextSteps: string;
  seoMetadata: {
    title: string;
    description: string;
    keywords: string[];
  };
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  autoRename: boolean;
  exportFormat: 'markdown' | 'json';
}
