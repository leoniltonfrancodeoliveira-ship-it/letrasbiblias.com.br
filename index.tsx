import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Logo } from "@/components/store/Logo";
import { ProductCard } from "@/components/store/ProductCard";
import { ProductFormModal, type ProductDraft } from "@/components/store/ProductFormModal";
import { CartDrawer } from "@/components/store/CartDrawer";
import { SellersPanel } from "@/components/store/SellersPanel";
import { deleteProduct as deleteProductFn, listProducts, listSellers, replaceAllProducts, upsertProduct, verifyPin } from "@/lib/products.functions";
import {
  CATS,
  cartCount,
  filterProducts,
  imagesOf,
  parseImport,
  PH,
  SELLERS,
  sellerLabel,
  whatsappUrl,
  type CartItem,
  type Product,
  type Seller,
} from "@/lib/catalog";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Letras e Bíblias e Variedades" },
      {
        name: "description",
        content:
          "Bíblias tradicionais, de estudo, capa jovem, letra gigante, livros e harpas cristãs. Entregamos em todo o Brasil.",
      },
      { property: "og:title", content: "Letras e Bíblias e Variedades" },
      {
        property: "og:description",
        content: "Livraria cristã em Araguaína - TO: Bíblias, livros e harpas com entrega para todo o Brasil.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type FormState = { id: number | null; category: string } | null;

function Index() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState("");
  const [seller, setSeller] = useState(SELLERS[0]!.number);
  const [sellers, setSellers] = useState<Seller[]>(SELLERS);
  const [sellersOpen, setSellersOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [admin, setAdmin] = useState(false);
  const [form, setForm] = useState<FormState>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [freteOpen, setFreteOpen] = useState(false);
  const [cep, setCep] = useState("");

  const reload = async () => {
    const res = await listProducts()
      .then((d) => ({ data: d, error: null }))
      .catch((e: Error) => ({ data: [] as Awaited<ReturnType<typeof listProducts>>, error: e }));
    const { data, error } = res;
    const sRows = await listSellers().catch(() => null);
    if (sRows && sRows.length) {
      setSellers(sRows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, number: r.number })));
    }
    if (error) {
      alert("Não foi possível carregar os produtos.");
    } else {
      setProducts(
        data.map((r) => ({
          id: r.id,
          name: r.name,
          category: r.category,
          price: Number(r.price),
          oldPrice: r.old_price == null ? null : Number(r.old_price),
          tag: r.tag,
          desc: r.description,
          images: r.images,
        })),
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    void reload();
  }, []);

  // Keep the cart's chosen seller valid after the list changes.
  useEffect(() => {
    if (!sellers.some((s) => s.number === seller)) setSeller(sellers[0]!.number);
  }, [sellers, seller]);

  const list = useMemo(() => filterProducts(products, cat, q), [products, cat, q]);

  const adminToggle = async () => {
    if (admin) {
      setAdmin(false);
      return;
    }
    const p = prompt("Digite a senha do lojista:");
    if (p === null) return;
    const r = await verifyPin({ data: { pin: p } });
    if (!r.ok) {
      alert("Senha incorreta.");
      return;
    }
    setPin(p);
    setAdmin(true);
    document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
  };

  const saveProduct = async (d: ProductDraft) => {
    const id = form?.id ?? Date.now();
    const images = d.images.filter((x) => !x.startsWith("data:image/svg+xml"));
    try {
      await upsertProduct({
        data: {
          pin,
          product: {
            id,
            ...d,
            images,
            ...(form?.id ? {} : { sortOrder: -Math.floor(Date.now() / 1000) }),
          },
        },
      });
    } catch (e) {
      alert("Não foi possível salvar: " + (e as Error).message);
      return;
    }
    if (form?.id) setCart((c) => c.map((x) => (x.id === id ? { ...x, name: d.name, price: d.price } : x)));
    setForm(null);
    await reload();
  };

  const deleteProduct = async (id: number) => {
    const p = products.find((x) => x.id === id);
    if (!p || !confirm('Excluir "' + p.name + '"?')) return;
    try {
      await deleteProductFn({ data: { pin, id } });
    } catch (e) {
      alert("Não foi possível excluir: " + (e as Error).message);
      return;
    }
    setCart((c) => c.filter((x) => x.id !== id));
    await reload();
  };

  const exportProducts = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(products)], { type: "application/json" }));
    a.download = "produtos-letras-e-biblias.json";
    a.click();
  };

  const importProducts = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const f = input.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const parsed = parseImport(String(r.result));
      input.value = "";
      if (!parsed) {
        alert("Arquivo inválido.");
        return;
      }
      if (!confirm("Isso substitui todos os produtos da loja. Continuar?")) return;
      replaceAllProducts({
        data: {
          pin,
          products: parsed.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            price: p.price,
            oldPrice: p.oldPrice ?? null,
            tag: p.tag ?? "",
            desc: p.desc ?? "",
            images: (p.images ?? []).filter((x) => x && x !== PH).slice(0, 3),
          })),
        },
      })
        .then(async () => {
          await reload();
          alert("Backup importado!");
        })
        .catch((err: Error) => alert("Não foi possível importar: " + err.message));
    };
    r.readAsText(f);
  };

  const addToCart = (id: number) => {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setCart((c) =>
      c.some((x) => x.id === id)
        ? c.map((x) => (x.id === id ? { ...x, q: x.q + 1 } : x))
        : [...c, { id, name: p.name, price: p.price, img: imagesOf(p)[0] ?? PH, q: 1 }],
    );
    setCartOpen(true);
  };

  const changeQty = (id: number, d: number) =>
    setCart((c) => c.map((x) => (x.id === id ? { ...x, q: x.q + d } : x)).filter((x) => x.q >= 1));

  const checkout = () => {
    if (!cart.length) {
      alert("Carrinho vazio!");
      return;
    }
    const url = whatsappUrl(cart, seller);
    // WhatsApp refuses to load inside a frame, so always open it as a full page.
    const win = window.open(url, "_blank");
    if (!win) {
      try {
        (window.top ?? window).location.href = url;
      } catch {
        window.location.href = url;
      }
    }
  };

  const editing = form?.id ? (products.find((x) => x.id === form.id) ?? null) : null;

  return (
    <div className="store-safe-area min-h-screen flex flex-col">
      <div className="bg-bo text-white text-xs sm:text-sm py-2 px-4 text-center font-semibold">
        🚚 Frete grátis para toda a cidade de Araguaína - TO! | Para o restante do Brasil: frete sob consulta via transportadora
      </div>

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur shadow-xs border-b border-sky-100">
        <div className="max-w-7xl mx-auto px-4 flex items-center justify-between gap-4 py-2">
          <a href="#" className="flex items-center gap-2 shrink-0">
            <Logo />
            <span className="font-extrabold text-logo-ink leading-tight text-lg">Letras e bíblias</span>
          </a>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar Bíblia, Harpa, Livro..."
            className="hidden md:block flex-1 max-w-md bg-bbs border border-sky-200 rounded-full px-4 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-bo"
          />
          <nav className="hidden lg:flex gap-5 text-sm font-semibold text-slate-600">
            <a href="#catalogo">Catálogo</a>
            <a href="#frete">Frete</a>
            <a href="#sobre">Sobre</a>
          </nav>
          <button
            onClick={() => setCartOpen((o) => !o)}
            className="relative p-3 rounded-full bg-sky-100 text-xl"
            aria-label="Abrir carrinho"
          >
            🛒
            <span className="absolute -top-1 -right-1 bg-bo text-white text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center">
              {cartCount(cart)}
            </span>
          </button>
        </div>
        <div className="md:hidden px-4 pb-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar..."
            className="w-full bg-bbs border border-sky-200 rounded-full px-4 py-2 text-sm focus:outline-hidden"
          />
        </div>
      </header>

      <main className="grow">
        <section className="bg-bo text-white">
          <div className="max-w-7xl mx-auto px-4 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div>
              <p className="text-3xl sm:text-4xl font-extrabold">🙏 Seja bem-vindo!</p>
              <p className="text-sm opacity-90">Que a Palavra de Deus ilumine o seu dia.</p>
            </div>
            <a href="#catalogo" className="bg-white text-bo font-black px-6 py-3 rounded-2xl shadow-lg text-lg">
              🔥 Promoção do dia
            </a>
          </div>
        </section>

        <section className="bg-linear-to-br from-sky-50 via-sky-100 to-amber-50 py-14 text-center border-b border-sky-100">
          <div className="max-w-3xl mx-auto px-4 space-y-5">
            <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900">
              Encontre a <span className="text-bb">Bíblia Perfeita</span> para a sua jornada
            </h1>
            <p className="text-slate-600">
              Bíblias tradicionais, de estudo, capa jovem, letra gigante, livros e harpas cristãs. Entregamos em todo o
              Brasil.
            </p>
            <a
              href="#catalogo"
              className="inline-block px-8 py-4 rounded-xl bg-bo hover:bg-boh text-white font-bold shadow-lg"
            >
              📖 Ver catálogo
            </a>
          </div>
        </section>

        <section className="bg-white border-b border-sky-100 py-6">
          <div className="max-w-7xl mx-auto px-4 flex gap-3 overflow-x-auto pb-2">
            {[["all", ["Todas", "▦"]] as const, ...Object.entries(CATS)].map(([k, v]) => (
              <button key={k} onClick={() => setCat(k)} className={`chip ${cat === k ? "on" : ""}`}>
                {v[1]} {v[0]}
              </button>
            ))}
          </div>
        </section>

        <section id="catalogo" className="py-12 max-w-7xl mx-auto px-4 w-full">
          <h2 className="text-3xl font-extrabold mb-6">Nosso acervo</h2>
          {admin && (
            <div className="mb-6 p-4 bg-white border-2 border-dashed border-bo rounded-2xl flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold mr-auto">🏪 Modo lojista</span>
              <button
                onClick={() => setSellersOpen(true)}
                className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-bold"
              >
                👩 Vendedoras e WhatsApp
              </button>
              <div className="flex flex-wrap gap-2">
                {Object.entries(CATS).map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => setForm({ id: null, category: k })}
                    className="px-3 py-2 bg-sky-50 hover:bg-sky-100 text-bbd rounded-xl text-xs font-bold"
                  >
                    + {v[0]}
                  </button>
                ))}
              </div>
              <button onClick={exportProducts} className="px-3 py-2 bg-slate-100 rounded-xl text-xs font-bold">
                ⬇ Backup
              </button>
              <label className="px-3 py-2 bg-slate-100 rounded-xl text-xs font-bold cursor-pointer">
                ⬆ Importar
                <input type="file" accept=".json" className="hidden" onChange={importProducts} />
              </label>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {loading ? (
              <p className="col-span-full text-center text-slate-500 py-12">Carregando produtos...</p>
            ) : list.length ? (
              list.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  admin={admin}
                  onBuy={addToCart}
                  onEdit={(id) => setForm({ id, category: p.category })}
                  onDelete={deleteProduct}
                />
              ))
            ) : (
              <p className="col-span-full text-center text-slate-500 py-12">Nenhum produto encontrado.</p>
            )}
          </div>
        </section>

        <section id="frete" className="py-12 bg-sky-50 border-y border-sky-100">
          <div className="max-w-xl mx-auto px-4 bg-white p-6 rounded-3xl shadow-lg">
            <h3 className="text-xl font-bold mb-3">🚚 Simular frete</h3>
            <div className="flex gap-3">
              <input
                value={cep}
                onChange={(e) => setCep(e.target.value)}
                maxLength={9}
                placeholder="00000-000"
                className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 text-sm"
              />
              <button onClick={() => setFreteOpen(true)} className="bg-bb text-white font-bold px-6 rounded-xl text-sm">
                Calcular
              </button>
            </div>
            {freteOpen && (
              <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between text-sm font-bold">
                <span>Jadlog Package</span>
                <span className="text-bo">R$ 14,90</span>
              </div>
            )}
          </div>
        </section>

        <section id="sobre" className="py-12 max-w-5xl mx-auto px-4 grid md:grid-cols-3 gap-6 text-center">
          <div className="p-6 bg-sky-50 rounded-3xl border border-sky-100">
            <div className="text-3xl">💳</div>
            <h3 className="font-bold mt-2">Parcelamento em até 6x</h3>
            <p className="text-sm text-slate-600 mt-1">Sem taxa de entrega em Araguaína - Tocantins.</p>
          </div>
          <div className="p-6 bg-orange-50 rounded-3xl border border-orange-100">
            <div className="text-3xl">👁</div>
            <h3 className="font-bold mt-2">Alta leitura</h3>
            <p className="text-sm text-slate-600 mt-1">Letra hipergigante e confortável para estudo e devoção.</p>
          </div>
          <div className="p-6 bg-sky-50 rounded-3xl border border-sky-100">
            <div className="text-3xl">🛡</div>
            <h3 className="font-bold mt-2">Embalagem protegida</h3>
            <p className="text-sm text-slate-600 mt-1">Garantia contra amassados no transporte.</p>
          </div>
        </section>
      </main>

      <footer className="bg-slate-900 text-slate-300 py-10 text-center text-xs border-t-4 border-bo space-y-2">
        <p className="font-bold text-white text-lg">
          Letras<span className="text-bo">&amp;</span>Bíblias
        </p>
        <p>Livraria cristã: Bíblias de estudo, letra gigante e harpas cristãs.</p>
        <p>
          📱 {sellers.map(sellerLabel).join(" · ")} · 📍 Araguaína - Tocantins
        </p>
        <p>© 2026 Letras e Bíblias e Variedades</p>
        <button onClick={adminToggle} className="text-slate-500 hover:text-bo">
          {admin ? "🔓 Sair do modo lojista" : "🔒 Área do lojista"}
        </button>
      </footer>

      {form && (
        <ProductFormModal
          key={form.id ?? "new-" + form.category}
          product={editing}
          defaultCategory={form.category}
          onClose={() => setForm(null)}
          onSave={saveProduct}
        />
      )}

      {cartOpen && (
        <CartDrawer
          cart={cart}
          seller={seller}
          sellers={sellers}
          onSeller={setSeller}
          onClose={() => setCartOpen(false)}
          onQty={changeQty}
          onCheckout={checkout}
        />
      )}

      {sellersOpen && (
        <SellersPanel
          sellers={sellers}
          pin={pin}
          onClose={() => setSellersOpen(false)}
          onSaved={(list) => {
            setSellers(list);
            setSellersOpen(false);
            alert("Vendedoras salvas! Todos os clientes vão ver a nova lista.");
          }}
        />
      )}
    </div>
  );
}
