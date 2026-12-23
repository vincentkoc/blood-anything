![La mascota roja de Blood señala un pico más alto en uno de los dos monitores. El resto de las gráficas es idéntico.](../assets/signal-check.jpg)

# Blood Anything

Migra una función a [Blood](https://github.com/anomalyco/blood) y compara la versión compilada con la original antes de modificar el código que la llama.

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Patrocina a vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**¿Cobrarías 7,95 $ de envío por un pedido de 50 $?** La [función original](../../examples/pricing.mjs) ofrece envío gratuito en pedidos de 50 $ o más. Una [versión migrada a la que le falta un `=`](../../examples/wrong.blood) compila y da el resultado correcto en los tres ejemplos registrados. Ninguno de ellos prueba un pedido de exactamente 50 $.

Blood Anything ejecuta ambas versiones con nuevos datos de entrada, incluidos importes cercanos a los de los ejemplos. Esto es lo que detecta la demostración:

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` es el subtotal en centavos. `false` indica que el cliente no es socio. Si el pedido alcanza justo el mínimo para el envío gratuito, el error le cuesta 7,95 $ a un cliente que no es socio.

## Instala sin clonar el repositorio

Usa npx para probar o Homebrew para disponer del comando en tu entorno. El comando skills añade instrucciones al proyecto actual. La CLI se instala por separado.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo study --prepare-only
```

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --formula vincentkoc/blood-anything/blood-anything
```

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

El paquete npm previsto es `@vincentkoc/blood-anything`. Su publicación en el registro está pendiente. Consulta la [instalación](../install.md) para configurar el compilador o trabajar sin conexión.

## Prueba el ejemplo desde una copia local del repositorio

Con **Node.js 24+** y Git, descarga las dependencias y prepara el ejemplo. Este paso no requiere un compilador ni ejecuta el código de ejemplo.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

Abre `.ports/study/README.md` para revisar los comandos. Para ejecutar la demostración, instala **Clang 16+** y usa la misma sesión de terminal. Los dos primeros comandos descargan [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli) y lo añaden a la ruta de búsqueda de esta sesión. Omítelos si ya tienes esa versión y su biblioteca estándar.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

El último comando llama al cliente exportado y muestra `Shipping boundary verified.` Usa un directorio nuevo para cada demostración. ¿Prefieres [npx](../install.md#run-without-a-checkout) o [Homebrew](../install.md#install-with-homebrew)? Ambos permiten ejecutar el ejemplo sin clonar el repositorio.

## Migra y ejecuta una función

**Ejecuta solo código de confianza.** La herramienta de línea de comandos ejecuta los módulos de origen, los procesos de compilación, las pruebas y los binarios nativos sin un entorno aislado. Mantén tus espacios de trabajo en privado: contienen rutas, datos de entrada y resultados.

Desde la misma copia del repositorio, convierte directamente la función que calcula los gastos de envío y llámala con los [tres casos originales](../../examples/cases.json):

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

Deberías ver `103/103` coincidencias y `results [795,0,0]`. Revisa `.ports/shipping/port.blood` y el veredicto en `.ports/shipping/gate.json`. Si la verificación es satisfactoria, el resultado solo se aplica a los datos de entrada probados, no a todas las llamadas posibles. La herramienta nunca redirige las llamadas a la nueva versión.

## Próximos pasos

- **Tu propia función:** [Consulta la sintaxis admitida](../conversion.md) para Python, JavaScript, TypeScript, Ruby, Go y Rust. [Corrige una migración fallida](../first-port.md) o aporta tu propia implementación en Blood.
- **Una aplicación:** [Crea la interfaz de línea de comandos de una tienda](../projects.md) a partir de dos funciones o [compara el comportamiento de las interfaces de línea de comandos y HTTP](../apps.md) con los casos de referencia registrados.
- **Un agente de programación:** [Instala la habilidad del proyecto](../install.md#add-a-skill-to-one-project) o [conecta un cliente MCP de solo lectura](../agents.md).
- **Antes de cambiar de versión:** [Pon a prueba una migración que haya superado la verificación](../verifier.md) y luego [compara las llamadas en tiempo real y vuelve a la versión anterior](../rollout.md).

[Todas las guías](../README.md) · [Referencia de comandos](../commands.md) · [Cómo contribuir](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Este proyecto se inspira en [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) y la [retrospectiva sobre el verificador de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Es independiente y no está afiliado a los autores de Blood.

Publicado bajo la licencia [MIT](../../LICENSE). Consulta el [registro de cambios](../../CHANGELOG.md) y el [procedimiento de publicación](../releasing.md).
