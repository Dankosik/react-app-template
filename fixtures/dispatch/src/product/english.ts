type Pagination = { count: number; page: number; pages: number; outOfRange: boolean };

export const english = {
  locale: 'en',
  t: (source: string) => source,
  pagination: ({ count, page, pages, outOfRange }: Pagination) => {
    const matches = `${count.toLocaleString('en')} ${count === 1 ? 'matching order' : 'matching orders'}`;
    return outOfRange
      ? `Page ${page} is no longer available. ${matches}.`
      : `${matches} · Page ${page} of ${pages}`;
  },
  goToPage: (page: number) => `Go to page ${page}`,
  language: null,
};
