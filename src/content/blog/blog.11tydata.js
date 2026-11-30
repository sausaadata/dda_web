// New blog posts written in the admin panel (/admin), as Markdown files.
// They share the address scheme (/posts/<slug>/), layout and lists with the posts imported from Pika.
export default {
  layout: "post.njk",
  tags: ["post"],
  templateEngineOverride: "md",
  eleventyComputed: {
    slug: (data) => data.slug || data.page.fileSlug,
    // Drafts are kept in the repository but get no page on the site.
    permalink: (data) => (data.draft ? false : `/posts/${data.slug || data.page.fileSlug}/`),
  },
};
