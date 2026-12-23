/** Answers shaped like the real services' (trimmed to the fields that are asked for). */

export const openLibraryDune = {
  numFound: 2,
  docs: [
    {
      key: "/works/OL893415W",
      title: "Dune",
      author_name: ["Frank Herbert"],
      first_publish_year: 1965,
      cover_i: 11481354,
    },
    { key: "/works/OL15358691W", title: "Dune Messiah", author_name: ["Frank Herbert", "X", "Y"] },
    { title: "No key" },
  ],
};

export const aniListFrieren = {
  data: {
    Page: {
      media: [
        {
          id: 154587,
          siteUrl: "https://anilist.co/anime/154587",
          format: "TV",
          synonyms: ["Frieren at the Funeral"],
          startDate: { year: 2023 },
          title: {
            romaji: "Sousou no Frieren",
            english: "Frieren: Beyond Journey’s End",
            native: "葬送のフリーレン",
          },
          coverImage: {
            large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587.jpg",
          },
          studios: { nodes: [{ name: "MADHOUSE" }] },
        },
        {
          id: 182255,
          siteUrl: "https://anilist.co/anime/182255",
          format: "ONA",
          synonyms: [],
          startDate: { year: null },
          title: { romaji: "Sousou no Frieren: Mini", english: null, native: null },
          coverImage: { large: null },
          studios: { nodes: [] },
        },
      ],
    },
  },
};

export const tmdbDune = {
  page: 1,
  results: [
    {
      media_type: "movie",
      id: 438631,
      title: "Dune",
      original_title: "Dune",
      release_date: "2021-09-15",
      poster_path: "/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
    },
    { media_type: "person", id: 1, name: "Someone" },
    {
      media_type: "tv",
      id: 90228,
      name: "Dune: Prophecy",
      original_name: "Dune: Prophecy",
      first_air_date: "2024-11-17",
      poster_path: null,
    },
  ],
};
