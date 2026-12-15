/* exported dishes, loadDishes, apiRequest */
// Работа с API.
// Описание API лежит в api.json, из него берём путь к списку блюд.
// Сам список блюд лежит в labs/api/dishes.json рядом со страницей.
// Заказ отправляется на сервер курса; если он недоступен, заказ сохраняется
// в localStorage браузера отдельно для каждого ключа.

const API_DESCRIPTION_URL = 'api.json';

// Сервер курса для GitHub Pages / Netlify.
const API_BASE = 'https://edu.std-900.ist.mospolytech.ru/labs/api';

// Папка с картинками блюд (относительно страницы lab8).
const IMAGE_FOLDER = '../images/menu/';

// Персональный ключ (UUIDv4). По нему заказы одного пользователя
// отделяются от заказов другого.
const API_KEY = '3291ead0-f0fc-4b93-b767-ae2f1e2256eb';

const ORDERS_STORAGE_KEY = `food-construct-orders-${API_KEY}`;

// Сюда попадают блюда после загрузки.
let dishes = [];

let apiDescription = null;

async function readJson(url) {
    let response;

    try {
        response = await fetch(url);
    } catch {
        throw new Error('Не удалось связаться с сервером. Проверьте подключение к интернету.');
    }

    if (!response.ok) {
        throw new Error(`Ошибка загрузки ${url}: ${response.status}`);
    }

    return response.json();
}

async function getApiDescription() {
    if (!apiDescription) {
        apiDescription = await readJson(API_DESCRIPTION_URL);
    }
    return apiDescription;
}

function readOrders() {
    try {
        const orders = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY));
        return Array.isArray(orders) ? orders : [];
    } catch {
        return [];
    }
}

// Проверка времени доставки: с 7:00 до 23:00, шаг 5 минут.
function checkDeliveryTime(time) {
    const match = /^(\d{2}):(\d{2})$/.exec(time || '');
    if (!match) {
        return 'Укажите время доставки';
    }

    const minutes = Number(match[1]) * 60 + Number(match[2]);
    if (minutes < 7 * 60 || minutes > 23 * 60) {
        return 'Доставка возможна с 7:00 до 23:00';
    }
    if (minutes % 5 !== 0) {
        return 'Время доставки должно быть кратно 5 минутам';
    }

    return null;
}

// Создание заказа: проверяет данные и сохраняет заказ, как это делал бы сервер.
async function createOrder(body) {
    const api = await getApiDescription();
    const data = body instanceof FormData ? Object.fromEntries(body.entries()) : { ...body };
    const orders = readOrders();

    if (orders.length >= api.limits.max_orders_per_user) {
        throw new Error(`Нельзя создать больше ${api.limits.max_orders_per_user} заказов`);
    }

    const required = ['full_name', 'email', 'phone', 'delivery_address', 'delivery_type'];
    if (required.some((field) => !String(data[field] || '').trim())) {
        throw new Error('Заполните все обязательные поля');
    }

    if (data.delivery_type === 'by_time') {
        const timeError = checkDeliveryTime(data.delivery_time);
        if (timeError) {
            throw new Error(timeError);
        }
    } else {
        delete data.delivery_time;
    }

    if (dishes.length === 0) {
        await loadDishes();
    }

    const dishFields = ['soup_id', 'main_course_id', 'salad_id', 'drink_id', 'dessert_id'];
    dishFields.forEach((field) => {
        if (data[field] === undefined || data[field] === '') {
            data[field] = null;
            return;
        }

        data[field] = Number(data[field]);
        if (!dishes.some((dish) => dish.id === data[field])) {
            throw new Error('В заказе есть несуществующее блюдо');
        }
    });

    const order = {
        ...data,
        id: orders.reduce((max, item) => Math.max(max, item.id), 0) + 1,
        subscribe: data.subscribe === '1' ? 1 : 0,
        created_at: new Date().toISOString()
    };

    orders.push(order);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));

    return order;
}

// Выполняет запрос к API и возвращает ответ в виде объекта.
// Если что-то пошло не так, выбрасывает ошибку с понятным текстом.
async function apiRequest(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();

    if (path === '/dishes' && method === 'GET') {
        return loadDishes();
    }

    if (path === '/orders' && method === 'POST') {
        return sendOrder(options.body);
    }

    throw new Error(`Запрос ${method} ${path} не поддерживается`);
}

// Отправка заказа на сервер курса через fetch.
// Если сервер недоступен (нет сети, просрочен сертификат), заказ сохраняется локально.
async function sendOrder(body) {
    const url = `${API_BASE}/orders?api_key=${API_KEY}`;
    let response;

    try {
        response = await fetch(url, { method: 'POST', body });
    } catch (error) {
        console.warn('Сервер API недоступен, заказ сохранён локально.', error);
        return createOrder(body);
    }

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (!response.ok || (data && data.error)) {
        const message = data && data.error ? data.error : `Ошибка сервера (код ${response.status})`;
        throw new Error(message);
    }

    return data;
}

async function loadDishes() {
    const api = await getApiDescription();

    // Ищем в описании API запрос, который отдаёт все блюда.
    const endpoint = api.endpoints.find(
        (item) => item.method === 'GET' && item.path.endsWith('/dishes')
    );

    if (!endpoint) {
        throw new Error('В api.json нет запроса для списка блюд');
    }

    // '/labs/api/dishes' -> 'labs/api/dishes.json' (путь внутри папки lab8).
    const data = await readJson(`${endpoint.path.slice(1)}.json`);

    if (!Array.isArray(data)) {
        throw new Error('Список блюд пришёл в неверном формате');
    }

    dishes = data.map((dish) => ({
        ...dish,
        image: IMAGE_FOLDER + dish.image
    }));

    return dishes;
}
