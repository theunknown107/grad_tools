/** The app's reading in the scorer's terms. */
export function prediction({ type, card, grades, error, ms, lines }) {
  if (grades) {
    const doubt = grades.warnings.some((w) => /SGPA of/.test(w));
    return {
      accepted: grades.rows.length > 0 && grades.sgpa !== null,
      type,
      ms: Math.round(ms),
      usn: grades.seatNumber,
      sgpa: grades.sgpa,
      cgpa: grades.cgpa,
      warned: [
        ...(grades.semester === null ? ['semester'] : []),
        ...(doubt ? ['sgpa', 'cgpa'] : []),
      ],
      rows: grades.rows.map((r) => ({
        semester: grades.semester,
        code: r.subjectCode,
        title: r.subjectTitle,
        credits: r.credits,
        grade: r.gradeLetter,
        flagged: r.warning !== null || doubt,
      })),
      lines,
    };
  }
  const accepted = type === 'result' && card.looksLikeResultCard;
  return {
    accepted,
    type,
    error,
    ms: Math.round(ms),
    usn: card?.seatNumber ?? null,
    sgpa: card?.sgpa ?? null,
    cgpa: card?.cgpa ?? null,
    warned: card?.warnings.some((w) => /semester/i.test(w.message)) ? ['semester'] : [],
    setAside: (card?.unreadableRows.length ?? 0) + (card?.otherSemesterRows?.length ?? 0),
    rows: (card?.rows ?? []).map((r) => ({
      semester: card.semester,
      code: r.subjectCode,
      title: r.subjectTitle,
      internal: r.internal,
      external: r.external,
      total: r.total,
      status: r.resultStatus,
      credits: r.credits ?? null,
      grade: r.gradeLetter ?? null,
      flagged: r.warnings.length > 0,
    })),
    lines,
  };
}
