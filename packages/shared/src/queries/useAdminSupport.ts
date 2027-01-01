import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  AdminTicket,
  AppPlatform,
  SupportTicketFilter,
  SupportTicketStatus,
} from '../models/adminSupport';
import { repos } from '../repos';

/**
 * The admin portal's support queue and Settings › Operations (audit A4, M30). Keys start
 * `['admin', ...]`, so `qk.admin.all` still sweeps them.
 */
const key = {
  support: ['admin', 'support'] as const,
  tickets: (filter: SupportTicketFilter, page: number) =>
    ['admin', 'support', 'tickets', filter, page] as const,
  ticket: (id: string) => ['admin', 'support', 'ticket', id] as const,
  operations: () => ['admin', 'operations'] as const,
};

export function useAdminTickets(filter: SupportTicketFilter, page: number) {
  return useQuery({
    queryKey: key.tickets(filter, page),
    queryFn: () => repos.adminSupport.tickets(filter, page),
    placeholderData: keepPreviousData,
  });
}

export function useAdminTicket(id: string | null) {
  return useQuery({
    queryKey: key.ticket(id ?? ''),
    queryFn: () => repos.adminSupport.ticket(id!),
    enabled: id !== null,
  });
}

/** The answer is the ticket as it now stands, so it goes straight in; the lists refresh behind it. */
function useTicketMutation<A>(run: (args: A) => Promise<AdminTicket>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (ticket) => client.setQueryData(key.ticket(ticket.id), ticket),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key.support });
      void client.invalidateQueries({ queryKey: ['admin', 'queues'] });
    },
  });
}

export function useReplyToTicket() {
  return useTicketMutation((args: { id: string; message: string }) =>
    repos.adminSupport.replyToTicket(args.id, args.message),
  );
}

export function useSetTicketStatus() {
  return useTicketMutation((args: { id: string; status: SupportTicketStatus }) =>
    repos.adminSupport.setTicketStatus(args.id, args.status),
  );
}

export function useAdminOperations() {
  return useQuery({
    queryKey: key.operations(),
    queryFn: () => repos.adminSupport.operations(),
  });
}

export function useSetAiEnabled() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { enabled: boolean; reason: string }) =>
      repos.adminSupport.setAiEnabled(input),
    onSuccess: (operations) => client.setQueryData(key.operations(), operations),
  });
}

export function useSetAppVersions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { platform: AppPlatform; minimum: string; latest: string }) =>
      repos.adminSupport.setAppVersions(input),
    onSuccess: (operations) => client.setQueryData(key.operations(), operations),
  });
}
