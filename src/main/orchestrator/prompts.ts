import type { Mode } from '../../shared/types'

const LEAD_INTRO =
  'You are the lead in a two-AI team. Another AI will review your work and may ask for changes.'

function leadModeNote(mode: Mode): string {
  return mode === 'folder'
    ? 'You are working in a folder on the user\'s computer (your current directory). Edit files directly to do the task, keep every change inside this folder, then finish with a short summary of what you changed and why.'
    : 'Do not try to read or write files. Give a complete, self-contained answer the user can use as is.'
}

function taskBlock(task: string): string {
  return `## Task from the user\n\n${task}`
}

export function leadDraftPrompt(task: string, mode: Mode): string {
  return [LEAD_INTRO, leadModeNote(mode), taskBlock(task)].join('\n\n')
}

export function leadRevisePrompt(
  task: string,
  mode: Mode,
  previous: string,
  critique: string
): string {
  return [
    LEAD_INTRO,
    leadModeNote(mode),
    taskBlock(task),
    `## Your previous answer\n\n${previous}`,
    `## The reviewer's critique\n\n${critique}`,
    mode === 'folder'
      ? 'Address the critique. Your earlier file edits are still in place; change the files further as needed, then give your full updated summary.'
      : 'Address the critique where it is right, and give your full revised answer (the whole answer, not just the changes). Do not mention the review process in the answer itself.'
  ].join('\n\n')
}

export function reviewPrompt(task: string, mode: Mode, answer: string, changes?: string): string {
  const parts = [
    'You are the reviewer in a two-AI team. Another AI (the lead) produced the answer below for the user\'s task. Do not edit any files and do not rewrite the answer yourself.',
    taskBlock(task),
    `## The lead's answer\n\n${answer}`
  ]
  if (mode === 'folder') {
    parts.push(`## Changes made to the files\n\n${changes ?? '(no files changed)'}`)
  }
  parts.push(
    'Review it critically: list specific mistakes, missing pieces, unclear parts and concrete improvements, most important first. If it fully does what the user asked, say so briefly.',
    'Your very last line must be exactly one of:\nVERDICT: APPROVED\nVERDICT: CHANGES NEEDED'
  )
  return parts.join('\n\n')
}
