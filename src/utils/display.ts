import chalk from 'chalk';
import ora, { type Ora } from 'ora';
import type { Slot, Reservation } from '../resy/types.js';

/**
 * Prints a numbered list of available slots.
 * Example line: "1. 7:30 PM — Indoor (2 top)"
 */
export function printSlots(slots: Slot[]): void {
  if (slots.length === 0) {
    console.log(chalk.yellow('No available slots.'));
    return;
  }

  slots.forEach((slot, index) => {
    const num = chalk.bold(`${index + 1}.`);
    const time = chalk.green(slot.time);
    const tableInfo = chalk.dim(`${slot.tableType} (${slot.partySize} top)`);
    console.log(`${num} ${time} — ${tableInfo}`);
  });
}

/**
 * Prints a list of upcoming reservations.
 * Example line: "Raoul's — 2026-03-20 at 7:30 PM (2 guests)"
 */
export function printReservations(reservations: Reservation[]): void {
  if (reservations.length === 0) {
    console.log(chalk.yellow('No upcoming reservations.'));
    return;
  }

  reservations.forEach((res) => {
    const restaurant = chalk.bold(res.restaurant);
    const date = res.date;
    const time = chalk.green(res.time);
    const guests = chalk.dim(`(${res.partySize} guest${res.partySize !== 1 ? 's' : ''})`);
    const confirmation = res.confirmationCode
      ? chalk.dim(` [${res.confirmationCode}]`)
      : '';
    console.log(`${restaurant} — ${date} at ${time} ${guests}${confirmation}`);
  });
}

/** Prints the details of a single confirmed reservation. */
export function printReservationDetails(res: Reservation): void {
  info('Restaurant: ' + res.restaurant);
  info('Date: ' + res.date + ' at ' + res.time);
  info('Party: ' + res.partySize + ' guests');
  if (res.confirmationCode !== undefined) {
    info('Confirmation: ' + res.confirmationCode);
  }
}

/**
 * Creates and starts an ora spinner with the given text.
 */
export function spinner(text: string): Ora {
  return ora(text).start();
}

/** Prints a green success message prefixed with a check mark. */
export function success(msg: string): void {
  console.log(chalk.green(`✓ ${msg}`));
}

/** Prints a red error message prefixed with a cross. */
export function error(msg: string): void {
  console.error(chalk.red(`✗ ${msg}`));
}

/** Prints a cyan informational message prefixed with an info symbol. */
export function info(msg: string): void {
  console.log(chalk.cyan(`ℹ ${msg}`));
}
