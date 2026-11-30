// New blog posts written in the admin panel (/admin), as Markdown files.
// They share the address scheme (/posts/<slug>/), layout and lists with the posts imported from Pika.
// - Draft (draft: true) or scheduled (date in the future): no public page, only a preview page at
//   /preview/<preview_key>/ that can be shared and is kept out of search engines.
// - Due and not a draft: published at /posts/<slug>/ (a scheduled post appears with the next build,
//   which .github/workflows/scheduled-posts.yml starts when its time comes).
const live = (data) => !data.draft && new Date(data.page.date) <= new Date();

export default {
  layout: "post.njk",
  tags: ["post"],
  templateEngineOverride: "md",
  eleventyComputed: {
    slug: (data) => data.slug || data.page.fileSlug,
    isPreview: (data) => !live(data),
    permalink: (data) => {
      if (live(data)) return `/posts/${data.slug || data.page.fileSlug}/`;
      return data.preview_key ? `/preview/${data.preview_key}/` : false;
    },
  },
};
