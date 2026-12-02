// Shop products (written in the admin panel: Shop). Each product gets a page at /shop/<file name>/.
export default {
  layout: "product.njk",
  tags: ["product"],
  eleventyComputed: {
    permalink: (d) => (d.draft ? false : `/shop/${d.page.fileSlug}/`),
    sku: (d) => d.page.fileSlug,
  },
};
