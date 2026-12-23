import { supabase } from '../lib/supabase';
import {
    mapBusinessProfileFromDb,
    normalizeBusinessProfileInput,
} from '../utils/businessProfile';
import {
    mapSalesSummaryFromDb,
    toSalesSummaryDbPayload,
    mapMonthlySnapshotFromDb,
    toMonthlySnapshotDbPayload,
} from '../utils/salesAggregator';
import {
    mapChatSessionFromDb,
    mapChatMessageFromDb,
} from '../utils/chatHelpers';
import {
    mapFixedExpenseFromDb,
    normalizeFixedExpenseInput,
} from '../utils/breakEven';
import {
    isResaleProduct,
    normalizeResaleProductFields,
    normalizeSupplyType,
} from '../utils/calculations';

function mapIngredientFromDb(row) {
    return {
        id: row.id,
        name: row.name,
        supplyType: normalizeSupplyType(row.supply_type),
        purchasePrice: Number(row.purchase_price),
        purchaseQty: Number(row.purchase_qty),
        purchaseUnit: row.purchase_unit,
    };
}

function mapDishFromDb(row) {
    const itemType = row.item_type === 'resale' ? 'resale' : 'recipe';
    return {
        id: row.id,
        name: row.name,
        itemType,
        purchasePrice:
            row.purchase_price !== null && row.purchase_price !== undefined
                ? Number(row.purchase_price)
                : null,
        purchaseQty:
            row.purchase_qty !== null && row.purchase_qty !== undefined
                ? Number(row.purchase_qty)
                : null,
        salePrice: row.sale_price !== null && row.sale_price !== undefined ? Number(row.sale_price) : null,
        items: (row.dish_items || []).map((item) => ({
            rowId: item.id,
            ingredientId: item.ingredient_id,
            quantity: Number(item.quantity),
        })),
    };
}

export async function fetchIngredients() {
    const { data, error } = await supabase
        .from('ingredients')
        .select('id, name, supply_type, purchase_price, purchase_qty, purchase_unit, created_at')
        .order('created_at', { ascending: false });

    if (error) throw error;
    return data.map(mapIngredientFromDb);
}

export async function createIngredient(ing) {
    const { data, error } = await supabase
        .from('ingredients')
        .insert({
            name: ing.name,
            supply_type: normalizeSupplyType(ing.supplyType),
            purchase_price: ing.purchasePrice,
            purchase_qty: ing.purchaseQty,
            purchase_unit: ing.purchaseUnit,
        })
        .select('id, name, supply_type, purchase_price, purchase_qty, purchase_unit')
        .single();

    if (error) throw error;
    return mapIngredientFromDb(data);
}

export async function updateIngredientInDb(ing) {
    const { data, error } = await supabase
        .from('ingredients')
        .update({
            name: ing.name,
            supply_type: normalizeSupplyType(ing.supplyType),
            purchase_price: ing.purchasePrice,
            purchase_qty: ing.purchaseQty,
            purchase_unit: ing.purchaseUnit,
        })
        .eq('id', ing.id)
        .select('id, name, supply_type, purchase_price, purchase_qty, purchase_unit')
        .single();

    if (error) throw error;
    return mapIngredientFromDb(data);
}

export async function deleteIngredientFromDb(id) {
    const { error } = await supabase.from('ingredients').delete().eq('id', id);
    if (error) throw error;
}

export async function fetchDishes() {
    const { data, error } = await supabase
        .from('dishes')
        .select('id, name, item_type, purchase_price, purchase_qty, sale_price, created_at, dish_items(id, ingredient_id, quantity)')
        .order('created_at', { ascending: false });

    if (error) throw error;
    return data.map(mapDishFromDb);
}

export async function createDish(dish) {
    if (isResaleProduct(dish)) {
        const { valid, error: validationError, payload } = normalizeResaleProductFields({
            purchasePrice: dish.purchasePrice,
            purchaseQty: dish.purchaseQty,
        });
        if (!valid) {
            throw new Error(validationError || 'INVALID_RESALE_FIELDS');
        }

        const { data: createdDish, error: dishError } = await supabase
            .from('dishes')
            .insert({
                name: dish.name,
                item_type: 'resale',
                purchase_price: payload.purchase_price,
                purchase_qty: payload.purchase_qty,
                sale_price: dish.salePrice ?? null,
            })
            .select('id, name, item_type, purchase_price, purchase_qty, sale_price')
            .single();

        if (dishError) throw dishError;
        return mapDishFromDb({ ...createdDish, dish_items: [] });
    }

    const { data: createdDish, error: dishError } = await supabase
        .from('dishes')
        .insert({
            name: dish.name,
            item_type: 'recipe',
            purchase_price: null,
            purchase_qty: null,
            sale_price: dish.salePrice ?? null,
        })
        .select('id, name, item_type, purchase_price, purchase_qty, sale_price')
        .single();

    if (dishError) throw dishError;

    const itemRows = dish.items.map((item) => ({
        dish_id: createdDish.id,
        ingredient_id: item.ingredientId,
        quantity: item.quantity,
    }));

    const { data: insertedItems, error: itemsError } = await supabase
        .from('dish_items')
        .insert(itemRows)
        .select('id, ingredient_id, quantity');
    if (itemsError) {
        await supabase.from('dishes').delete().eq('id', createdDish.id);
        throw itemsError;
    }

    return mapDishFromDb({ ...createdDish, dish_items: insertedItems });
}

export async function updateDishInDb(dish) {
    if (isResaleProduct(dish)) {
        const { valid, error: validationError, payload } = normalizeResaleProductFields({
            purchasePrice: dish.purchasePrice,
            purchaseQty: dish.purchaseQty,
        });
        if (!valid) {
            throw new Error(validationError || 'INVALID_RESALE_FIELDS');
        }

        const { error: dishError } = await supabase
            .from('dishes')
            .update({
                name: dish.name,
                item_type: 'resale',
                purchase_price: payload.purchase_price,
                purchase_qty: payload.purchase_qty,
                sale_price: dish.salePrice ?? null,
            })
            .eq('id', dish.id);

        if (dishError) throw dishError;

        const { error: clearItemsError } = await supabase
            .from('dish_items')
            .delete()
            .eq('dish_id', dish.id);

        if (clearItemsError) throw clearItemsError;

        const { data, error: fetchError } = await supabase
            .from('dishes')
            .select('id, name, item_type, purchase_price, purchase_qty, sale_price, dish_items(id, ingredient_id, quantity)')
            .eq('id', dish.id)
            .single();

        if (fetchError) throw fetchError;
        return mapDishFromDb(data);
    }

    const { data: existingRows, error: existingError } = await supabase
        .from('dish_items')
        .select('id, ingredient_id')
        .eq('dish_id', dish.id);

    if (existingError) throw existingError;

    const { error: dishError } = await supabase
        .from('dishes')
        .update({
            name: dish.name,
            item_type: 'recipe',
            purchase_price: null,
            purchase_qty: null,
            sale_price: dish.salePrice ?? null,
        })
        .eq('id', dish.id);

    if (dishError) throw dishError;

    const validItems = dish.items.filter((item) => item.ingredientId !== null && item.ingredientId !== undefined);
    if (validItems.length > 0) {
        const upsertRows = validItems.map((item) => ({
            dish_id: dish.id,
            ingredient_id: item.ingredientId,
            quantity: item.quantity,
        }));

        const { error: upsertError } = await supabase
            .from('dish_items')
            .upsert(upsertRows, { onConflict: 'dish_id,ingredient_id' });

        if (upsertError) throw upsertError;
    }

    const nullItems = dish.items.filter((item) => item.ingredientId === null && item.rowId);
    for (const item of nullItems) {
        const { error: nullUpdateError } = await supabase
            .from('dish_items')
            .update({ quantity: item.quantity })
            .eq('id', item.rowId)
            .eq('dish_id', dish.id);

        if (nullUpdateError) throw nullUpdateError;
    }

    const keptIngredientIds = new Set(validItems.map((item) => item.ingredientId));
    const keptNullRowIds = new Set(nullItems.map((item) => item.rowId));
    const removedRowIds = (existingRows || [])
        .filter((row) =>
            row.ingredient_id !== null
                ? !keptIngredientIds.has(row.ingredient_id)
                : !keptNullRowIds.has(row.id)
        )
        .map((row) => row.id);

    if (removedRowIds.length > 0) {
        const { error: deleteError } = await supabase
            .from('dish_items')
            .delete()
            .eq('dish_id', dish.id)
            .in('id', removedRowIds);

        if (deleteError) throw deleteError;
    }

    const { data, error: fetchError } = await supabase
        .from('dishes')
        .select('id, name, item_type, purchase_price, purchase_qty, sale_price, dish_items(id, ingredient_id, quantity)')
        .eq('id', dish.id)
        .single();

    if (fetchError) throw fetchError;
    return mapDishFromDb(data);
}

export async function updateDishSalePriceInDb(id, salePrice) {
    const { data, error } = await supabase
        .from('dishes')
        .update({ sale_price: salePrice ?? null })
        .eq('id', id)
        .select('id, name, item_type, purchase_price, purchase_qty, sale_price, dish_items(id, ingredient_id, quantity)')
        .single();

    if (error) throw error;
    return mapDishFromDb(data);
}

export async function deleteDishFromDb(id) {
    const { error } = await supabase.from('dishes').delete().eq('id', id);
    if (error) throw error;
}

export async function fetchBusinessProfile() {
    const { data, error } = await supabase
        .from('business_profiles')
        .select(
            'business_type, city, country, operation_model, target_segment, local_notes, exchange_rate, operating_days_per_month'
        )
        .maybeSingle();

    if (error) throw error;
    return mapBusinessProfileFromDb(data);
}

export async function upsertBusinessProfile(userId, profile) {
    const { valid, payload } = normalizeBusinessProfileInput(profile);
    if (!valid) {
        throw new Error('Business type, city, and country are required (at least 2 characters each).');
    }

    const { data, error } = await supabase
        .from('business_profiles')
        .upsert(
            {
                user_id: userId,
                ...payload,
            },
            { onConflict: 'user_id' }
        )
        .select(
            'business_type, city, country, operation_model, target_segment, local_notes, exchange_rate, operating_days_per_month'
        )
        .single();

    if (error) throw error;
    return mapBusinessProfileFromDb(data);
}

export async function fetchSalesSummary() {
    const { data, error } = await supabase
        .from('sales_summaries')
        .select(
            'period_start, period_end, days_covered, weekday_share_pct, weekend_share_pct, peak_days, monthly_trend, product_mix, unmapped_share_pct, source_format, updated_at'
        )
        .maybeSingle();

    if (error) throw error;
    return mapSalesSummaryFromDb(data);
}

export async function upsertSalesSummary(userId, summary) {
    const payload = toSalesSummaryDbPayload(userId, summary);

    const { data, error } = await supabase
        .from('sales_summaries')
        .upsert(payload, { onConflict: 'user_id' })
        .select(
            'period_start, period_end, days_covered, weekday_share_pct, weekend_share_pct, peak_days, monthly_trend, product_mix, unmapped_share_pct, source_format, updated_at'
        )
        .single();

    if (error) throw error;
    return mapSalesSummaryFromDb(data);
}

export async function deleteSalesSummary(userId) {
    const { error } = await supabase
        .from('sales_summaries')
        .delete()
        .eq('user_id', userId);

    if (error) throw error;
}

export async function fetchMonthlySnapshots() {
    const { data, error } = await supabase
        .from('sales_monthly_snapshots')
        .select(
            'month, period_start, period_end, days_covered, total_volume, total_revenue, day_volumes, product_stats, source_format, updated_at'
        )
        .order('month', { ascending: true });

    if (error) throw error;
    return (data || []).map(mapMonthlySnapshotFromDb);
}

export async function upsertMonthlySnapshots(userId, snapshots) {
    const payloads = snapshots.map((snap) => toMonthlySnapshotDbPayload(userId, snap));

    const { data, error } = await supabase
        .from('sales_monthly_snapshots')
        .upsert(payloads, { onConflict: 'user_id,month' })
        .select(
            'month, period_start, period_end, days_covered, total_volume, total_revenue, day_volumes, product_stats, source_format, updated_at'
        )
        .order('month', { ascending: true });

    if (error) throw error;
    return (data || []).map(mapMonthlySnapshotFromDb);
}

export async function deleteMonthlySnapshot(userId, month) {
    const { error } = await supabase
        .from('sales_monthly_snapshots')
        .delete()
        .eq('user_id', userId)
        .eq('month', month);

    if (error) throw error;
}

export async function deleteAllMonthlySnapshots(userId) {
    const { error } = await supabase
        .from('sales_monthly_snapshots')
        .delete()
        .eq('user_id', userId);

    if (error) throw error;
}

export async function fetchChatSessions() {
    const { data, error } = await supabase
        .from('ai_chat_sessions')
        .select('id, title, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(50);

    if (error) throw error;
    return (data || []).map(mapChatSessionFromDb);
}

export async function fetchChatMessages(sessionId) {
    const { data, error } = await supabase
        .from('ai_chat_messages')
        .select('id, session_id, role, content, provider, model, created_at')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true })
        .limit(200);

    if (error) throw error;
    return (data || []).map(mapChatMessageFromDb);
}

export async function deleteChatSession(sessionId) {
    const { error } = await supabase
        .from('ai_chat_sessions')
        .delete()
        .eq('id', sessionId);

    if (error) throw error;
}

export async function fetchFixedExpenses() {
    const { data, error } = await supabase
        .from('fixed_expenses')
        .select('id, name, category, monthly_amount, is_active, created_at, updated_at')
        .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapFixedExpenseFromDb);
}

export async function createFixedExpense(expense) {
    const { valid, error: validationError, payload } = normalizeFixedExpenseInput(expense);
    if (!valid) {
        throw new Error(validationError || 'INVALID_EXPENSE');
    }

    const { data, error } = await supabase
        .from('fixed_expenses')
        .insert(payload)
        .select('id, name, category, monthly_amount, is_active, created_at, updated_at')
        .single();

    if (error) throw error;
    return mapFixedExpenseFromDb(data);
}

export async function updateFixedExpenseInDb(expense) {
    const { valid, error: validationError, payload } = normalizeFixedExpenseInput(expense);
    if (!valid) {
        throw new Error(validationError || 'INVALID_EXPENSE');
    }

    const { data, error } = await supabase
        .from('fixed_expenses')
        .update(payload)
        .eq('id', expense.id)
        .select('id, name, category, monthly_amount, is_active, created_at, updated_at')
        .single();

    if (error) throw error;
    return mapFixedExpenseFromDb(data);
}

export async function toggleFixedExpenseActiveInDb(id, isActive) {
    const { data, error } = await supabase
        .from('fixed_expenses')
        .update({ is_active: Boolean(isActive) })
        .eq('id', id)
        .select('id, name, category, monthly_amount, is_active, created_at, updated_at')
        .single();

    if (error) throw error;
    return mapFixedExpenseFromDb(data);
}

export async function deleteFixedExpenseFromDb(id) {
    const { error } = await supabase
        .from('fixed_expenses')
        .delete()
        .eq('id', id);

    if (error) throw error;
}