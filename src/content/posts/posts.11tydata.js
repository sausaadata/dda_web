export default {
  layout: "post.njk",
  tags: ["post"],
  templateEngineOverride: false,
  eleventyComputed: {
    permalink: (data) => `/posts/${data.slug}/`,
  },
};
