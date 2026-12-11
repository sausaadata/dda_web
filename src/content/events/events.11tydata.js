// Events (written in the admin panel: Events). Each one gets a page at /events/<file name>/,
// appears on /events/ and in the calendar (/calendar/), and can sell tickets.
export default {
  layout: "event.njk",
  tags: ["event"],
  eleventyComputed: {
    permalink: (d) => (d.draft ? false : `/events/${d.page.fileSlug}/`),
    eventId: (d) => d.page.fileSlug,
  },
};
