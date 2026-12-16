import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  formatCurrencyCents,
  getProjectClassInfo,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
} from '@solve/shared';
import { projects } from '../db/schema.js';
import type { AppEnv } from '../types.js';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CRAWLER_UA_PATTERN =
  /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|twitterbot|linkedinbot|slackbot|discordbot|facebookexternalhit|whatsapp/i;

export function isSearchCrawler(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return CRAWLER_UA_PATTERN.test(userAgent);
}

export const seoRoutes = new Hono<AppEnv>();

seoRoutes.get('/robots.txt', (c) => {
  const config = c.get('config');
  const body = [
    'User-agent: *',
    'Allow: /',
    'Allow: /open-projects',
    'Allow: /projects/',
    'Disallow: /disputes/',
    'Disallow: /balance',
    'Disallow: /procurer/',
    'Disallow: /bidder/',
    `Sitemap: ${config.appOrigin}/sitemap.xml`,
  ].join('\n');
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
});

seoRoutes.get('/sitemap.xml', async (c) => {
  const db = c.get('db');
  const config = c.get('config');

  const publicProjects = await db
    .select({
      id: projects.id,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .where(
      and(
        eq(projects.status, PROJECT_STATUSES.OPEN),
        eq(projects.visibility, PROJECT_VISIBILITIES.PUBLIC),
      ),
    )
    .orderBy(desc(projects.publishedAt));

  const urls = [
    `<url><loc>${escapeXml(config.appOrigin)}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${escapeXml(config.appOrigin)}/open-projects</loc><changefreq>hourly</changefreq><priority>0.9</priority></url>`,
    ...publicProjects.map(
      (p) =>
        `<url><loc>${escapeXml(`${config.appOrigin}/projects/${p.id}`)}</loc><lastmod>${escapeXml(p.updatedAt)}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`,
    ),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
});

async function renderProjectSeoHtml(
  db: AppEnv['Variables']['db'],
  appOrigin: string,
  id: string,
) {
  const rows = await db
    .select()
    .from(projects)
    .where(
      and(
        eq(projects.id, id),
        eq(projects.status, PROJECT_STATUSES.OPEN),
        eq(projects.visibility, PROJECT_VISIBILITIES.PUBLIC),
      ),
    )
    .limit(1);

  const project = rows[0];
  if (!project) {
    return {
      status: 404 as const,
      html: '<!doctype html><html><head><meta name="robots" content="noindex, nofollow" /></head><body>Not found</body></html>',
    };
  }

  const classInfo = getProjectClassInfo(project.rewardAmountCents);
  const priceText = formatCurrencyCents(project.rewardAmountCents, project.currency);
  const pageUrl = `${appOrigin}/projects/${project.id}`;
  const snippet = project.description.slice(0, 160);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: project.title,
    description: project.description,
    datePosted: project.publishedAt ?? project.createdAt,
    employmentType: 'CONTRACTOR',
    baseSalary: {
      '@type': 'MonetaryAmount',
      currency: project.currency,
      value: {
        '@type': 'QuantitativeValue',
        value: project.rewardAmountCents / 100,
        unitText: 'PROJECT',
      },
    },
    hiringOrganization: {
      '@type': 'Organization',
      name: APP_CONFIG.APP_NAME,
      sameAs: appOrigin,
    },
    url: pageUrl,
  });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.title)} (${escapeHtml(priceText)} ${classInfo.emoji}) — ${APP_CONFIG.APP_NAME}</title>
  <meta name="description" content="${escapeHtml(snippet)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${escapeHtml(pageUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(project.title)} — ${escapeHtml(priceText)}" />
  <meta property="og:description" content="${escapeHtml(snippet)}" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <main>
    <h1>${escapeHtml(project.title)}</h1>
    <p>Reward: ${escapeHtml(priceText)} (${escapeHtml(classInfo.label)} ${classInfo.emoji})</p>
    <p>${escapeHtml(project.description)}</p>
    <a href="${escapeHtml(pageUrl)}">View Call for Bid on ${APP_CONFIG.APP_NAME}</a>
  </main>
</body>
</html>`;

  return { status: 200 as const, html };
}

seoRoutes.get('/seo/projects/:id', async (c) => {
  const result = await renderProjectSeoHtml(
    c.get('db'),
    c.get('config').appOrigin,
    c.req.param('id'),
  );
  return c.html(result.html, result.status);
});

// Edge crawler routing: serve SSR SEO HTML when bots hit /projects/:id directly
seoRoutes.get('/projects/:id', async (c, next) => {
  if (!isSearchCrawler(c.req.header('User-Agent'))) {
    await next();
    return;
  }
  const result = await renderProjectSeoHtml(
    c.get('db'),
    c.get('config').appOrigin,
    c.req.param('id'),
  );
  return c.html(result.html, result.status);
});
