"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { CART_QUERY_KEYS } from "@/common/lib/constants";

import { fetchCartItemsAction } from "../actions/cart.action";
import { useCart } from "./use-cart.hook";

/**
 * Cart lines resolved on the server for what the store holds. Ids the
 * viewer cannot buy are pruned from the store so they never linger; lines
 * whose print window closed are switched to digital and remembered so the
 * cart can inform the viewer.
 */
export function useCartItems() {
  const { lines, hydrated, add, remove } = useCart();
  const [downgradedIds, setDowngradedIds] = useState<string[]>([]);

  const query = useQuery({
    queryKey: CART_QUERY_KEYS.items(lines),
    queryFn: async () => {
      const result = await fetchCartItemsAction(lines);
      for (const id of result.unavailableIds) remove(id);
      const downgraded = result.items.filter((item) => item.printDowngraded).map((item) => item.id);
      if (downgraded.length > 0) {
        setDowngradedIds((prev) => [...new Set([...prev, ...downgraded])]);
        for (const id of downgraded) add(id, "digital");
      }
      return result;
    },
    enabled: hydrated && lines.length > 0,
    staleTime: 30 * 1000,
  });

  return {
    hydrated,
    lines,
    items: lines.length === 0 ? [] : (query.data?.items ?? []),
    downgradedCount: downgradedIds.length,
    isLoading: hydrated && lines.length > 0 && query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}
