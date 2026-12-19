import {
  executeFaultSpec,
  installScopedFetchStub,
  normalizeHeaders,
  type FaultSpec,
  type RecordedFetchRequest,
} from "./httpFake";

export interface FakeGithubUser {
  id: number;
  login: string;
  name: string;
  avatar_url: string;
  emails: Array<{ email: string; primary: boolean; verified: boolean }>;
}

export interface FakeGithubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  private: boolean;
  default_branch: string;
  owner: { login: string };
  updated_at: string;
  pushed_at: string;
}

type RouteMatcher = string | RegExp;
type RouteResolver =
  | FaultSpec
  | ((req: RecordedFetchRequest, parsedUrl: URL) => FaultSpec | Promise<FaultSpec>);

/**
 * Fault-injecting fake for GitHub OAuth (`https://github.com/*`) and
 * GitHub REST/GraphQL APIs (`https://api.github.com/*`).
 */
export class FakeGitHub {
  readonly requests: RecordedFetchRequest[] = [];
  private readonly faultQueue: FaultSpec[] = [];
  private readonly routes: Array<{ method?: string; matcher: RouteMatcher; resolver: RouteResolver }> = [];

  private user: FakeGithubUser = {
    id: 1001,
    login: "octocat",
    name: "The Octocat",
    avatar_url: "https://avatars.githubusercontent.com/u/1001?v=4",
    emails: [{ email: "octocat@example.com", primary: true, verified: true }],
  };

  private repos: FakeGithubRepo[] = [
    {
      id: 5001,
      name: "talentgraph-sample",
      full_name: "octocat/talentgraph-sample",
      html_url: "https://github.com/octocat/talentgraph-sample",
      description: "Sample repository",
      language: "TypeScript",
      stargazers_count: 12,
      forks_count: 2,
      private: false,
      default_branch: "main",
      owner: { login: "octocat" },
      updated_at: "2026-01-10T00:00:00.000Z",
      pushed_at: "2026-01-10T00:00:00.000Z",
    },
  ];

  private commitsByRepo = new Map<string, unknown[]>();
  private accessTokenValue = "gho_fake_access_token_123";

  setDefaultUser(overrides: Partial<FakeGithubUser>): void {
    this.user = { ...this.user, ...overrides };
  }

  setDefaultRepos(repos: FakeGithubRepo[]): void {
    this.repos = repos;
  }

  setDefaultCommits(repoFullName: string, commits: unknown[]): void {
    this.commitsByRepo.set(repoFullName.toLowerCase(), commits);
  }

  setAccessToken(token: string): void {
    this.accessTokenValue = token;
  }

  /** Enqueues a one-shot fault returned on the very next GitHub request. */
  enqueueFault(spec: FaultSpec): void {
    this.faultQueue.push(spec);
  }

  /** Registers a route override matched against `pathname` (newest wins). */
  setRoute(matcher: RouteMatcher, resolver: RouteResolver, method?: string): void {
    this.routes.push({ method: method?.toUpperCase(), matcher, resolver });
  }

  reset(): void {
    this.requests.length = 0;
    this.faultQueue.length = 0;
    this.routes.length = 0;
    this.commitsByRepo.clear();
  }

  install(): { restore: () => void } {
    return installScopedFetchStub((url, init) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      const host = parsed.hostname.toLowerCase();
      if (host !== "github.com" && host !== "api.github.com") {
        return null;
      }
      return this.handleRequest(parsed, init);
    });
  }

  async fetch(pathOrUrl: string, init?: RequestInit): Promise<Response> {
    const url = pathOrUrl.startsWith("http")
      ? new URL(pathOrUrl)
      : new URL(pathOrUrl.startsWith("/") ? `https://api.github.com${pathOrUrl}` : `https://api.github.com/${pathOrUrl}`);
    return this.handleRequest(url, init);
  }

  private async handleRequest(parsed: URL, init?: RequestInit): Promise<Response> {
    const method = (init?.method ?? "GET").toUpperCase();
    const recorded: RecordedFetchRequest = {
      url: parsed.toString(),
      method,
      headers: normalizeHeaders(init?.headers),
      bodyText: typeof init?.body === "string" ? init.body : null,
    };
    this.requests.push(recorded);

    const queued = this.faultQueue.shift();
    if (queued) {
      return executeFaultSpec(queued, init?.signal);
    }

    const pathname = parsed.pathname;
    for (let i = this.routes.length - 1; i >= 0; i -= 1) {
      const route = this.routes[i];
      if (route.method && route.method !== method) continue;
      const matched =
        typeof route.matcher === "string"
          ? pathname === route.matcher
          : route.matcher.test(pathname);
      if (matched) {
        const spec =
          typeof route.resolver === "function"
            ? await route.resolver(recorded, parsed)
            : route.resolver;
        return executeFaultSpec(spec, init?.signal);
      }
    }

    return executeFaultSpec(this.resolveDefault(parsed, recorded), init?.signal);
  }

  private resolveDefault(parsed: URL, req: RecordedFetchRequest): FaultSpec {
    const pathname = parsed.pathname;

    if (parsed.hostname === "github.com" && pathname === "/login/oauth/access_token") {
      return {
        mode: "ok",
        status: 200,
        body: { access_token: this.accessTokenValue, token_type: "bearer", scope: "read:user user:email" },
      };
    }

    if (pathname === "/user") {
      return {
        mode: "ok",
        status: 200,
        body: {
          id: this.user.id,
          login: this.user.login,
          name: this.user.name,
          avatar_url: this.user.avatar_url,
          email: this.user.emails[0]?.email ?? null,
        },
      };
    }

    if (pathname === "/user/emails") {
      return { mode: "ok", status: 200, body: this.user.emails };
    }

    if (pathname === "/user/repos" || /^\/users\/[^/]+\/repos$/.test(pathname)) {
      return { mode: "ok", status: 200, body: this.repos };
    }

    const repoMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)$/);
    if (repoMatch) {
      const fullName = `${repoMatch[1]}/${repoMatch[2]}`.toLowerCase();
      const found = this.repos.find((r) => r.full_name.toLowerCase() === fullName);
      if (!found) {
        return { mode: "httpError", status: 404, body: { message: "Not Found" } };
      }
      return { mode: "ok", status: 200, body: found };
    }

    const commitsMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/commits$/);
    if (commitsMatch) {
      const fullName = `${commitsMatch[1]}/${commitsMatch[2]}`.toLowerCase();
      const custom = this.commitsByRepo.get(fullName);
      if (custom) {
        return { mode: "ok", status: 200, body: custom };
      }
      return {
        mode: "ok",
        status: 200,
        body: [
          {
            sha: "abc123def456",
            commit: {
              message: "feat: initial implementation",
              author: { name: this.user.name, email: this.user.emails[0]?.email ?? "octocat@example.com", date: "2026-01-10T00:00:00.000Z" },
            },
            author: { login: this.user.login },
            parents: [],
          },
        ],
      };
    }

    const treeMatch = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/git\/trees\/.+$/);
    if (treeMatch) {
      return {
        mode: "ok",
        status: 200,
        body: {
          sha: "abc123def456",
          truncated: false,
          tree: [{ path: "src/index.ts", type: "blob", size: 250, sha: "blob123" }],
        },
      };
    }

    if (pathname === "/graphql" && req.method === "POST") {
      return { mode: "ok", status: 200, body: { data: {} } };
    }

    return { mode: "httpError", status: 404, body: { message: `Unhandled FakeGitHub route: ${pathname}` } };
  }
}
